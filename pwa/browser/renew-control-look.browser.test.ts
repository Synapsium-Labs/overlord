// Renew now for the Overlord (wave 410, plan step 5; fix round 1 of review 6536, F11): the overview card's Renew now row and the
// palette's Renew now, for a coordinator and for the Overlord, at a phone width and a desk width in both skins, in a real
// Chrome over the production build. What jsdom cannot hold: the row is drawn inside the viewport with its words whole (no
// text clipped or ellipsized, the page never scrolling sideways), and the palette lists Renew now, enabled, inside the
// viewport. The coordinators' rows carry the longest generation words this wave draws: a due under a standing hold-off, live
// and in shadow (review 6537 M8). The outcome words (Renewed, and Not restored with its cause) need a press and a later frame,
// so they are not drawn here: the jsdom cases in `test/session-renew-request.test.tsx` hold them.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/renew-control-look.browser.test.ts )`.
// `CCRC_SHOTS=<a directory>` keeps one picture of the card and one of the palette per view and session.
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@ccrc/ui';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer } from './app';
import { fleetSession } from '../test/fleetFixture';

const VIEWS: AppView[] = [REFINED, INSTRUMENT].flatMap((skin) => [390, 1280].map((width) => ({ skin, theme: PHOSPHOR, width })));
const named = (v: AppView): string => `${v.skin}, ${v.width}px`;

const HOLD_UNTIL = Date.now() + 3 * 60 * 60_000;
const COORDINATOR = fleetSession({
  id: 'lane-a-project-a', wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a', workspace: null,
  name: null, status: 'idle', bucket: 'idle', role: 'coordinator',
  generation: { kind: 'live', term: 1, n: 5, due: { kind: 'due', why: 'hard-cap', cls: 'hard' }, holdOff: { until: HOLD_UNTIL }, lane: 'live' },
});
const SHADOW_COORDINATOR = fleetSession({
  id: 'lane-a-project-b', wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a', workspace: null,
  name: null, status: 'idle', bucket: 'idle', role: 'coordinator',
  generation: { kind: 'live', term: 1, n: 7, due: { kind: 'due', why: 'hard-cap', cls: 'hard' }, holdOff: { until: HOLD_UNTIL }, lane: 'shadow' },
});
const OVERLORD = fleetSession({
  id: 'lane-a-overlord', wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a', workspace: null,
  name: null, status: 'idle', bucket: 'idle', role: 'overlord',
  generation: { kind: 'live', term: 2, n: 12, due: { kind: 'none' }, lane: 'live' },
});
const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': { accounts: [], projected: null, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false }] },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a' }] },
    '/api/runs': [], '/api/claims': [],
  },
  fleetFrames: [{ type: 'fleet', sessions: [COORDINATOR, SHADOW_COORDINATOR, OVERLORD] }],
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

/** Open the overview card where it is closed (the float's header button at a narrower desk, the foot handle on a phone), and
 *  wait for its Renew now row. */
async function openCard(page: Page): Promise<void> {
  const open = await page.evaluate(() => document.querySelector('#overview[data-open="true"]') !== null);
  if (!open) await page.click(".chat-head [data-command='toggle-overview'], .chat .overview-handle");
  await page.waitForSelector('[data-section="overview"] button[data-command="session-renew"]', { timeout: 20_000 });
  await page.waitForTimeout(400); // the sheet's rise settles
}

/** What is wrong with the Renew now row as drawn: its box outside the viewport, a text inside it clipped, the page scrolling
 *  sideways. Also its words, and the words it is described by. */
async function rowFaults(page: Page): Promise<{ faults: string[]; text: string; described: string; disabled: boolean }> {
  return page.evaluate(() => {
    const out: string[] = [];
    const row = document.querySelector<HTMLButtonElement>('[data-section="overview"] button[data-command="session-renew"]');
    if (row === null) return { faults: ['no Renew now row'], text: '', described: '', disabled: true };
    row.scrollIntoView({ block: 'center' });
    const r = row.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) out.push('the row has no box');
    if (r.left < -0.5 || r.right > window.innerWidth + 0.5) out.push(`the row leaves the viewport (${Math.round(r.left)}..${Math.round(r.right)} of ${window.innerWidth})`);
    for (const el of [row, ...row.querySelectorAll<HTMLElement>('*')]) {
      const cs = getComputedStyle(el);
      const name = `${el.tagName.toLowerCase()}.${el.className.toString().split(' ')[0]} "${(el.textContent ?? '').slice(0, 30)}"`;
      if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible') out.push(`${name}: clipped (${el.scrollWidth} > ${el.clientWidth})`);
      if (cs.textOverflow === 'ellipsis' && cs.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1) out.push(`${name}: ellipsized`);
      const b = el.getBoundingClientRect();
      if (b.width > 0 && (b.right > r.right + 1 || b.left < r.left - 1)) out.push(`${name}: runs out of the row`);
    }
    if (document.documentElement.scrollWidth > window.innerWidth + 0.5) out.push('the page scrolls sideways');
    const described = (row.getAttribute('aria-describedby') ?? '').split(' ').filter((x) => x !== '')
      .map((x) => document.getElementById(x)?.textContent ?? '').join(' ');
    return { faults: out, text: row.textContent ?? '', described, disabled: row.disabled };
  });
}

// @promise OVD-S235
it('shows a verification reason on a second device in both skins without submitting renewal', async () => {
  const missing: string[] = [];
  for (const skin of [REFINED, INSTRUMENT]) for (const width of [390, 1440, 2560]) {
    const view = { skin, theme: PHOSPHOR, width };
    const marked = { ...OVERLORD, generation: { ...OVERLORD.generation, notVerified: { why: 'nothing-fair' } } };
    const { ctx, page, errors } = await openApp(browser!, view, {
      ...FIXTURE, fleetFrames: [{ type: 'fleet', sessions: [COORDINATOR, SHADOW_COORDINATOR, marked] }],
    });
    try {
      let requests = 0;
      await ctx.route('**/api/sessions/*/renew', route => { requests++; return route.abort(); });
      await page.goto(`${server!.origin}/s/${OVERLORD.id}`);
      await page.waitForSelector('.chat-head .status-line');
      await openCard(page);
      const row = await rowFaults(page);
      const words = page.locator('[data-section="overview"] button[data-command="session-renew"] [data-generation]');
      const visible = await words.innerText();
      const shots = process.env.CCRC_SHOTS;
      if (shots) await page.screenshot({ path: path.join(shots, `verification-${view.skin}-${view.width}.png`) });
      expect(errors).toEqual([]);
      expect(requests).toBe(0);
      expect(row.faults).toEqual([]);
      expect(row.disabled).toBe(false);
      expect(visible).toMatch(/generation 12/i);
      if (!/not verified.*nothing fair/is.test(visible) || !/nothing fair/i.test(row.described)) missing.push(named(view));
    } finally { await ctx.close(); }
  }
  expect(missing).toEqual([]);
}, 120_000);

describe('the Renew now row and the palette, at a phone and at a desk', () => {
  for (const view of VIEWS) {
    for (const [who, session, words] of [['a coordinator', COORDINATOR, /held off/], ['a coordinator in shadow', SHADOW_COORDINATOR,
      /recorded in shadow · renewal waits: held off/], ['the Overlord', OVERLORD, /generation 12/i]] as const) {
      it(`${who}, ${named(view)}`, async () => {
        const { ctx, page, errors } = await openApp(browser!, view, FIXTURE);
        try {
          await page.goto(`${server!.origin}/s/${session.id}`);
          await page.waitForSelector('.chat-head .status-line', { timeout: 20_000 });
          await page.waitForTimeout(500); // the first paint's transitions and the fleet frame settle
          await openCard(page);
          const row = await rowFaults(page);
          const shots = process.env.CCRC_SHOTS;
          const shot = `${session.id}-${view.skin}-${view.width}`;
          if (shots) await page.screenshot({ path: path.join(shots, `renew-card-${shot}.png`) });
          expect(row.faults).toEqual([]);
          expect(row.text).toMatch(/Renew now/);
          expect(`${row.text} ${row.described}`).toMatch(words);
          expect(row.disabled).toBe(false);
          // The palette, searched for it, lists Renew now, enabled, inside the viewport.
          await page.keyboard.press('Control+K');
          await page.keyboard.type('Renew');
          const option = page.getByRole('option', { name: /Renew now/ });
          await option.waitFor({ timeout: 10_000 });
          await page.waitForTimeout(300); // the list settles on the search
          const opt = await option.evaluate((el) => {
            const b = el.getBoundingClientRect();
            return { disabled: el.getAttribute('aria-disabled') === 'true', left: b.left, right: b.right, top: b.top, bottom: b.bottom,
              width: window.innerWidth, height: window.innerHeight, sideways: document.documentElement.scrollWidth > window.innerWidth + 0.5 };
          });
          expect(opt.disabled).toBe(false);
          expect(opt.left).toBeGreaterThanOrEqual(-0.5);
          expect(opt.right).toBeLessThanOrEqual(opt.width + 0.5);
          expect(opt.top).toBeGreaterThanOrEqual(-0.5);
          expect(opt.bottom).toBeLessThanOrEqual(opt.height + 0.5);
          expect(opt.sideways).toBe(false);
          if (shots) await page.screenshot({ path: path.join(shots, `renew-palette-${shot}.png`) });
          expect(errors).toEqual([]);
        } finally {
          await ctx.close();
        }
      });
    }
  }
});
