// The project tree and the project page draw their names as names, not buttons (D-9902), in a real Chrome over the production
// build, both skins, at a desk (1440), light. jsdom lays nothing out, so what is measured here is what a component case cannot
// hold: a tree row is one line with its chevron a tap square (BareRow's `w-full` made the chevron share the row with the
// name), a name has no hairline (GHOST_ANCHOR is the ghost BUTTON's shape), a programme card's title starts at the card's
// content start instead of sitting centred in a full-width box (off-screen in a narrow column), and the side panel's chosen
// view is drawn as chosen.
//
// With `CCRC_SHOTS` set to a directory, each case writes the page as drawn (`project-tree-names-<skin>.png`).
//
//   CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/project-tree-names.browser.test.ts
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright-core';
import { INSTRUMENT, REFINED } from '@ccrc/ui';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type DistServer } from './app';
import { fleetSession } from '../test/fleetFixture';

const programme = (slug: string, title: string): object => ({ slug, title, state: 'open', homeProject: 'project-a' });
const FIXTURE: AppFixture = {
  api: {
    '/api/products': {
      ok: true,
      products: [{
        id: 1, name: 'project-a', createdAt: 1, repositories: ['project-a'],
        programmes: [programme('prog-a', 'Programme A'), programme('prog-b', 'Programme B')],
        poolOf: null, trackerOf: null, counts: { repositories: 1, programmes: 2, liveProgrammes: 2, openRuns: 0 },
      }],
      unassigned: [],
    },
  },
  fleetFrames: [{ type: 'fleet', sessions: [fleetSession({ id: 'lane-a-one', project: 'project-a', bucket: 'idle' })] }],
};

let dist: string | undefined;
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

describe('the project tree and the project page draw names, not buttons (D-9902)', () => {
  for (const skin of [INSTRUMENT, REFINED]) {
    it(`${skin}, 1440px: one-line tree rows, chevrons a tap square, no hairline on a name, card titles at the start`, async () => {
      const { ctx, page, errors } = await openApp(browser!, { skin, theme: 'light', width: 1440 }, FIXTURE);
      try {
        await page.goto(server!.origin + '/projects/1');
        await page.waitForSelector('.pt-tree .pt-name', { timeout: 20_000 });
        await page.waitForSelector('.pv-card .pp-card-title', { timeout: 20_000 });
        await page.evaluate(async () => { await document.fonts.ready; });
        const shots = process.env.CCRC_SHOTS;
        if (shots) await page.screenshot({ path: path.join(shots, `project-tree-names-${skin}.png`) });

        const m = await page.evaluate(() => {
          const box = (el: Element): DOMRect => el.getBoundingClientRect();
          const tap = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tap-min')) || 44;
          const transparent = (el: Element): boolean => {
            const c = getComputedStyle(el).borderTopColor;
            return getComputedStyle(el).borderTopWidth === '0px' || c === 'transparent' || /rgba\(.*,\s*0\)$/.test(c);
          };
          const rows = [...document.querySelectorAll('.pt-tree .pt-project > :first-child, .pt-tree .pt-programme > :first-child')].map((r) => box(r).height);
          const chevrons = [...document.querySelectorAll('.pt-tree .pt-chevron')].map((c) => box(c).width);
          const names = [...document.querySelectorAll('.pt-tree .pt-name, .pt-tree .pt-coordinator')].map(transparent);
          const titles = [...document.querySelectorAll('.pv-card .pp-card')].map((card) => {
            const title = card.querySelector('.pp-card-title')!;
            const range = document.createRange();
            range.selectNodeContents(title);
            const text = range.getBoundingClientRect();
            return {
              text: title.textContent, hairline: !transparent(title),
              startOffset: text.left - box(card).left, visible: text.width > 0 && text.right <= window.innerWidth,
            };
          });
          return { tap, rows, chevrons, names, titles };
        });

        expect(m.rows.length).toBeGreaterThanOrEqual(3); // the project and its two programmes
        for (const h of m.rows) expect(h, 'a tree row is one line at the tap floor').toBeLessThanOrEqual(m.tap + 4);
        for (const w of m.chevrons) expect(w, 'a chevron is a tap square, not a share of the row').toBeLessThanOrEqual(m.tap + 1);
        expect(m.names.every(Boolean), 'no name in the tree wears a hairline').toBe(true);
        expect(m.titles.map((t) => t.text)).toEqual(['Programme A', 'Programme B']);
        for (const t of m.titles) {
          expect(t.hairline, `${t.text}: no hairline`).toBe(false);
          expect(t.visible, `${t.text}: its words are on screen`).toBe(true);
          expect(t.startOffset, `${t.text}: starts at the card's content start, not centred`).toBeLessThan(40);
        }
        expect(await page.locator('[data-panel-view]').count()).toBe(0);
        expect(await page.getByRole('link', { name: 'Manage projects' }).getAttribute('href')).toBe('/settings/projects');
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 90_000);
  }
});

// @promise OVD-S20
it.fails('keeps project actions reachable with long names at phone and desk widths', async () => {
  const title = 'Programme ' + 'long-name-'.repeat(12);
  const geometry: boolean[] = [];
  for (const skin of [INSTRUMENT, REFINED]) {
    for (const width of [320, 390, 1280, 1440]) {
      const fixture: AppFixture = {
        ...FIXTURE, api: { ...FIXTURE.api, '/api/products': { ok: true, unassigned: [], products: [{
          id: 1, name: 'project-a', createdAt: 1, repositories: ['project-a'], programmes: [programme('prog-a', title)],
          poolOf: null, trackerOf: null, counts: { repositories: 1, programmes: 1, liveProgrammes: 1, openRuns: 0 },
        }] } },
      };
      const { ctx, page, errors } = await openApp(browser!, { skin, theme: 'light', width }, fixture);
      try {
        await page.goto(server!.origin + '/projects/1');
        const link = page.locator('.pp-card-title');
        await link.waitFor({ timeout: 15_000 });
        await page.evaluate(() => document.fonts.ready);
        await link.focus();
        await page.keyboard.press('Tab');
        const details = page.locator('[data-project] details');
        const fitted = await page.evaluate(() => {
          const a = document.querySelector('.pp-card-title')!.getBoundingClientRect();
          const b = document.querySelector('[data-project] summary')?.getBoundingClientRect();
          return document.documentElement.scrollWidth <= document.documentElement.clientWidth
            && a.left >= 0 && a.right <= innerWidth && a.height >= 40
            && b !== undefined && b.left >= 0 && b.right <= innerWidth && b.height >= 40
            && document.activeElement === document.querySelector('[data-project] summary');
        });
        if (fitted) await page.keyboard.press('Enter');
        geometry.push(fitted && await details.evaluate((el) => el.hasAttribute('open')) && errors.length === 0);
      } finally {
        await ctx.close();
      }
    }
  }
  expect(geometry).toEqual(Array(8).fill(true));
}, 120_000);

// @promise OVD-S16
it.fails('dashboard follows the confirmed current lead, never a retained binding or legacy claimant', async () => {
  const row = { slug: 'prog-a', title: 'Programme A', currentWave: null, waveOf: null, claimedBy: 'lane-a-one',
    waves: { working: 0, waiting: 0, queued: 0, done: 0, failed: 0 }, lastMoveAt: null, ending: null,
    coordinatorLine: 'led', boundSession: 'lane-a-one', coordinator: 'lane-a-one' };
  const sessions = ['lane-a-one', 'lane-a-two'].map(id => fleetSession({ id, name: 'Same name', project: 'project-a',
    presence: 'alive', tasks: { total: 3, running: 1, done: 1, active: 'Checking the import' } }));
  const frame = { type: 'fleet', sessions };
  const api = { ...FIXTURE.api, '/api/programmes': { ok: true, closedToday: { operator: 0, sweep: 0, coordinator: 0 }, programmes: [row] } };
  const { ctx, page } = await openApp(browser!, { skin: REFINED, theme: 'light', width: 390 }, { api, fleetFrames: [frame] });
  try {
    const link = page.getByRole('link', { name: 'Open coordinator for Programme A' });
    await page.goto(server!.origin + '/projects/1');
    await page.locator('.pp-card-title').first().waitFor();
    await expect.poll(() => link.count()).toBe(1);
    expect(await link.getAttribute('href')).toBe('/s/lane-a-one');
    expect(await page.locator('[data-project]').innerText()).toContain('Checking the import');
    row.boundSession = row.coordinator = 'lane-a-two';
    await page.reload();
    await expect.poll(() => link.count()).toBe(1);
    expect(await link.getAttribute('href')).toBe('/s/lane-a-two');
    row.coordinatorLine = 'no-coordinator';
    await page.reload();
    await page.locator('.pp-card-title').first().waitFor();
    expect(await link.count()).toBe(0);
    expect(await page.locator('.pp-card-title').first().getAttribute('href')).toBe('/programmes/prog-a');
  } finally { await ctx.close(); }
});

// @promise OVD-S17
it.fails('dashboard shows completed waves against all outcomes and omits empty progress', async () => {
  const row = { slug: 'prog-a', title: 'Programme A', currentWave: null, waveOf: null, claimedBy: null,
    waves: { working: 1, waiting: 0, queued: 0, done: 2, failed: 1 }, lastMoveAt: null, ending: null };
  const empty = { ...row, slug: 'prog-b', title: 'Programme B', waves: { ...row.waves, done: 0, failed: 0, working: 0 } };
  const api = { ...FIXTURE.api, '/api/programmes': { ok: true, closedToday: { operator: 0, sweep: 0, coordinator: 0 }, programmes: [row, empty] } };
  const { ctx, page } = await openApp(browser!, { skin: INSTRUMENT, theme: 'light', width: 390 }, { ...FIXTURE, api });
  try {
    await page.goto(server!.origin + '/projects/1');
    await page.locator('.pp-card-title').first().waitFor();
    const meter = page.getByRole('progressbar', { name: 'Programme A waves' });
    await expect.poll(() => meter.count()).toBe(1);
    expect(await meter.getAttribute('aria-valuenow') ?? await meter.getAttribute('value')).toBe('2');
    expect(await meter.getAttribute('aria-valuemax') ?? await meter.getAttribute('max')).toBe('4');
    expect(await page.locator('.pp-cards').innerText()).toContain('2 of 4 waves done');
    expect(await page.locator('.pp-cards').getByRole('progressbar').count()).toBe(1);
  } finally { await ctx.close(); }
});

// @promise OVD-S18
it.fails('dashboard distinguishes missing input, measured zero and a dropped link', async () => {
  const { ctx, page, send, cut } = await openApp(browser!, { skin: REFINED, theme: 'light', width: 390 }, FIXTURE);
  try {
    await page.goto(server!.origin + '/projects/1');
    await page.locator('.pp-card-title').first().waitFor();
    const status = page.getByRole('region', { name: 'Project activity' });
    await expect.poll(() => status.count()).toBe(1);
    expect(await status.innerText()).toContain('Checking activity');
    expect(await status.innerText()).not.toContain('0 waiting');
    send('/ws/fleet', { type: 'runs', runs: [] });
    send('/ws/fleet', { type: 'waiting', waiting: { items: [], cleared: [], goals: [] } });
    await expect.poll(() => status.innerText()).toContain('0 waiting on you');
    expect(await status.innerText()).toContain('0 open runs');
    cut();
    await expect.poll(() => status.innerText()).toContain('Last known activity');
    expect(await status.innerText()).not.toContain('0 waiting');
  } finally { await ctx.close(); }
});

// @promise OVD-S19
it.fails('dashboard keeps repository usage in details with a fallback for earlier servers', async () => {
  const product: { trackedRepositories?: string[] } = { trackedRepositories: ['project-a', 'shared'] };
  const products = { ok: true, unassigned: [], products: [{ id: 1, name: 'Project A', createdAt: 1, repositories: ['project-a'],
    ...product, poolOf: null, trackerOf: null, counts: { repositories: 1, programmes: 1, liveProgrammes: 1, openRuns: 0 },
    programmes: [{ ...programme('prog-a', 'Programme A'), repositories: ['shared'] }] }] };
  const { ctx, page } = await openApp(browser!, { skin: INSTRUMENT, theme: 'light', width: 1280 }, {
    ...FIXTURE, api: { ...FIXTURE.api, '/api/products': products },
  });
  try {
    await page.goto(server!.origin + '/projects/1');
    await page.locator('.pp-card-title').first().waitFor();
    const details = page.locator('[data-project] details');
    expect(await details.count()).toBe(1);
    expect(await details.evaluate(el => el.hasAttribute('open'))).toBe(false);
    await details.locator('summary').click();
    expect(await details.locator('[data-sources="repositories"]').innerText()).toBe('project-a, shared');
    expect(await details.locator('[data-repositories="prog-a"]').innerText()).toContain('shared');
    expect(await page.locator('.pp-cards [data-repositories]').count()).toBe(0);
    delete products.products[0]!.trackedRepositories;
    await page.reload();
    await details.locator('summary').click();
    expect(await details.locator('[data-sources="repositories"]').innerText()).toBe('project-a');
  } finally { await ctx.close(); }
});
