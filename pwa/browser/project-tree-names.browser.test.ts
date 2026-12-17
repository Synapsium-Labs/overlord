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
          const names = [...document.querySelectorAll('.pt-tree .pt-name')].map(transparent);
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
          const views = [...document.querySelectorAll('.panel-view [aria-pressed]')];
          const ground = (sel: string): string => {
            const el = views.find((v) => v.getAttribute('aria-pressed') === sel);
            return el === undefined ? 'none' : `${getComputedStyle(el).backgroundColor}|${getComputedStyle(el).borderTopColor}`;
          };
          return { tap, rows, chevrons, names, titles, chosen: ground('true'), other: ground('false') };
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
        expect(m.chosen, 'the chosen view is drawn apart from the other').not.toBe(m.other);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 90_000);
  }
});
