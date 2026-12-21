import { afterAll, beforeAll, expect, it } from 'vitest';
import { chromium, type Browser, type Locator, type Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@ccrc/ui';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer } from './app';

const phones: AppView[] = [
  { skin: REFINED, theme: PHOSPHOR, width: 390 },
  { skin: INSTRUMENT, theme: 'light', width: 390 },
];

const fixture: AppFixture = {
  api: {
    '/health': { ok: true, build: null, caps: ['overlord-v1'] },
    '/api/accounts': { accounts: [], projected: null, roster: [] },
    '/api/projects': { roots: ['/w'], projects: [] },
    '/api/runs': { runs: [] },
    '/api/claims': [],
  },
  fleetFrames: [
    { type: 'fleet', sessions: [] },
    { type: 'runs', runs: [] },
    { type: 'coord', coord: { pause: 'clear' } },
  ],
};

let server: DistServer | undefined;
let browser: Browser | undefined;
beforeAll(async () => {
  const dist = sharedDist();
  server = await serveDist(dist);
  browser = await chromium.launch({ executablePath: resolveChrome(), headless: true });
});
afterAll(async () => {
  await browser?.close();
  await server?.close();
});

async function visit(view: AppView, path: string, check: (page: Page) => Promise<void>) {
  const { ctx, page, errors } = await openApp(browser!, view, fixture);
  try {
    await page.goto(server!.origin + path);
    await check(page);
    expect(errors).toEqual([]);
  } finally {
    await ctx.close();
  }
}

const debugRow = (page: Page) => page.locator('a[data-section="debug"]');
const debugHeading = (page: Page) => page.getByRole('heading', { name: 'Debug', level: 2 });

async function tabToDebug(page: Page) {
  const row = debugRow(page);
  await row.waitFor();
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    if (await row.evaluate(el => el === document.activeElement)) return;
  }
  throw new Error('Tab did not reach Debug');
}

// Locator clicks and Playwright actionability checks can scroll a hidden target into view.
// Measure before acting again and hit-test the label to detect a fixed bar covering it.
async function visibleFocus(target: Locator) {
  await target.waitFor();
  return target.evaluate(async el => {
    await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    // The browser hit-tests the view-transition overlay until the route crossfade ends.
    const transition = (document as Document & { activeViewTransition?: { finished: Promise<void> } }).activeViewTransition;
    if (transition) await transition.finished;
    const label = el.querySelector('.settings-index-name') ?? el;
    const box = label.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return {
      focused: el === document.activeElement,
      visible: box.top >= 0 && box.bottom <= innerHeight && box.height > 0 && hit !== null && el.contains(hit),
    };
  });
}

it.each(phones)('tabs to the visible Debug row in $skin', async view => {
  await visit(view, '/settings', async page => {
    await tabToDebug(page);
    expect(await visibleFocus(debugRow(page))).toEqual({ focused: true, visible: true });
  });
});

it.each(phones)('focuses the visible heading on direct Debug entry in $skin', async view => {
  await visit(view, '/settings/debug', async page => {
    expect(await visibleFocus(debugHeading(page))).toEqual({ focused: true, visible: true });
  });
});

// @promise OVD-S40
it.fails.each(phones)('reveals the focused heading after keyboard entry in $skin', async (view) => {
  await visit(view, '/settings', async (page) => {
    await tabToDebug(page);
    await page.keyboard.press('Enter');
    expect(await visibleFocus(debugHeading(page))).toEqual({ focused: true, visible: true });
  });
});

// @promise OVD-S41
it.fails.each(phones)('reveals the focused row on return from a direct link in $skin', async (view) => {
  await visit(view, '/settings/debug', async (page) => {
    await page.getByRole('button', { name: 'Back to Settings' }).click();
    expect(await visibleFocus(debugRow(page))).toEqual({ focused: true, visible: true });
  });
});
