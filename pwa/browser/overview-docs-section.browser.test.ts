// The session Overview card's Docs section (desktop polish wave 242; spec 2026-11-29 §2.8; plan 2026-11-23 Task 6c) in a real
// Chrome over the production build, on local fixtures: a phone (390 px, the sheet), a laptop (1280 px) and a wide desk (1920
// px), in both skins. `test/overview-docs-section.test.tsx` holds its behaviour in jsdom (what it reads, when, the words and
// the door it replaces); this file holds what only an engine can say:
//   * the section is in the card at each width, folded on arrival, its pill the full list's count, after Work state's place;
//   * open: Specs then Plans, one row each, a long title cut with an ellipsis on its one line, the row with no address text
//     and not a link, the links and See all at the tap floor, nothing wider than its box and no sideways page scroll;
//   * the Overview section has no Docs door beside it;
//   * one programme read for the page, in the home project, however often the section is folded and opened.
//
// The app answers from a fixture (`browser/app.ts`), the Docs reader's reads from a route of this file's: no server, no ccd.
// Neutral names only: the repository is public. The merge queue is this file's arbiter. Run:
//   CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts --maxWorkers=2 browser/overview-docs-section.browser.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, REFINED } from '@ccrc/ui';
import { DOCS_RESPONSE_HEADERS, type DocsProgrammeEntry, type DocsProgrammeOk } from '../../shared/docs';
import { COMMIT_A } from '../test/docsFixtures';
import { fleetSession } from '../test/fleetFixture';
import { run } from '../test/rollupFixture';
import { withRunBinding } from '../test/runBindingFixture';
import { backlogFrame, longTranscript, openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer, type OpenedApp } from './app';
import { resolveChrome } from './harness';

const SKINS = [REFINED, INSTRUMENT] as const;
const WIDTHS = [390, 1280, 1920] as const;

const ID = 'lane-a-project-a-quiet-basin';
const COORD = 'lane-a-project-a';
const LONG = 'a-deliberately-long-title-without-a-break-that-has-to-be-cut-in-the-card-at-every-width-and-keeps-going';
const SPEC = `2026-12-01-${LONG}-design.md`;
const PLAN = '2026-12-02-prog-a.md';
const EVENTS = longTranscript(6);
const LAST_TEXT = (EVENTS.at(-1) as { text: string }).text;

const RUNS = [run(7, COORD, ID, { program: 'prog-a', programTitle: 'Programme A', project: 'project-a', homeProject: 'project-a' })];
const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': {
      accounts: [], projected: null, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', pool: null, homeAble: true, hidden: false }],
    },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a' }] },
    '/api/runs': { runs: RUNS, nextBefore: null }, '/api/claims': [],
  },
  fleetFrames: [
    { type: 'fleet', sessions: withRunBinding([
      fleetSession({ id: ID, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a/quiet-basin',
        workspace: 'quiet-basin', name: 'quiet-basin', status: 'idle', bucket: 'idle', model: 'model-x', effort: 'high' }),
      fleetSession({ id: COORD, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', name: 'the coordinator', role: 'coordinator' }),
    ], RUNS) },
    { type: 'runs', runs: RUNS },
  ],
  socketFrames: { [`/ws/session/${ID}`]: [backlogFrame(EVENTS)] },
};

const pe = (over: Partial<DocsProgrammeEntry>): DocsProgrammeEntry => ({
  section: 'specs', path: SPEC, title: null, titleFrom: 'file', key: true, keyRank: 1, where: { word: 'default' }, onDefault: 'yes', ...over,
});
/** The programme's list: a key spec with a long title, a key plan on no branch, a later key spec, and the ledger. */
const LISTING: DocsProgrammeOk = {
  project: 'project-a', slug: 'prog-a', facts: 'recorded',
  ledger: { path: 'prog-a.md', served: 'refs/remotes/origin/main', commit: COMMIT_A, draft: false, onDefault: 'yes' },
  keyFrom: 'heading', pin: 'used',
  groups: [
    { group: 'Specs', entries: [pe({}), pe({ path: '2026-11-01-older-design.md', keyRank: 3 })] },
    { group: 'Plans', entries: [pe({ section: 'plans', path: PLAN, keyRank: 2, where: { word: 'nowhere' }, onDefault: 'no' })] },
    { group: 'Notes', entries: [pe({ section: 'programs', path: 'prog-a.md', key: false, keyRank: null })] },
  ],
  count: 5, listed: 5, bounded: { references: false, entries: false, lookups: 0 }, dropped: {},
};

let server: DistServer;
let browser: Browser;
beforeAll(async () => {
  const dist = sharedDist();
  server = await serveDist(dist);
  browser = await chromium.launch({ executablePath: resolveChrome(), headless: true });
}, 180_000);
afterAll(async () => { await browser?.close(); await server?.close(); });

const SECTION = '#overview [data-section="docs"]';
const DOOR = '.chat-head [data-command="toggle-overview"]';

/** The session screen in `view`, the Docs reader's programme read answered from `LISTING`; resolves with the card open.
 *  `reads` collects every programme read's pathname, in order. */
async function open(view: AppView): Promise<{ app: OpenedApp; page: Page; reads: string[] }> {
  const app = await openApp(browser, view, FIXTURE);
  const reads: string[] = [];
  await app.ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
    const url = new URL(route.request().url());
    const head = { ...DOCS_RESPONSE_HEADERS, 'content-type': 'application/json; charset=utf-8' };
    if (url.pathname.endsWith('/programme')) {
      reads.push(url.pathname);
      await route.fulfill({ status: 200, headers: head, body: JSON.stringify({ ok: true, programme: LISTING, cacheAgeMs: null }) });
    } else {
      await route.fulfill({ status: 404, headers: head, body: JSON.stringify({ ok: false }) });
    }
  });
  const { page } = app;
  await page.goto(`${server.origin}/s/${ID}`);
  await page.waitForFunction((text) => document.body.textContent?.includes(text) === true, LAST_TEXT, { timeout: 20_000 });
  if (!(await page.locator(SECTION).isVisible())) {
    await page.locator(view.width < 900 ? '.chat .overview-handle' : DOOR).click();
  }
  await page.locator(SECTION).waitFor({ timeout: 20_000 });
  await page.waitForFunction((sel) => document.querySelector(`${sel} .insp-count`)?.textContent === '5', SECTION, { timeout: 20_000 });
  return { app, page, reads };
}

interface Read {
  readonly expanded: string | null;
  readonly order: string[];
  readonly groups: string[];
  readonly links: { text: string; href: string; height: number }[];
  readonly plain: string[];
  readonly specCut: boolean;
  readonly specOneLine: boolean;
  readonly overflow: string[];
  readonly sideScroll: number;
  readonly docsDoor: number;
}
const measure = (page: Page): Promise<Read> => page.evaluate((sel) => {
  const s = document.querySelector<HTMLElement>(sel)!;
  const card = document.getElementById('overview')!;
  const label = s.querySelector<HTMLElement>('[data-doc-group="Specs"] .insp-row-label');
  const overflow: string[] = [];
  for (const el of s.querySelectorAll<HTMLElement>('*')) {
    if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'hidden' && getComputedStyle(el).overflowX !== 'visible') {
      overflow.push(el.className || el.tagName);
    }
  }
  if (s.scrollWidth > s.clientWidth + 1) overflow.push('the section');
  const lineH = label === null ? 0 : parseFloat(getComputedStyle(label).lineHeight) || 0;
  return {
    expanded: s.querySelector('.insp-fold')?.getAttribute('aria-expanded') ?? null,
    order: [...card.querySelectorAll<HTMLElement>('[data-section]')].map((e) => e.dataset.section ?? ''),
    groups: [...s.querySelectorAll<HTMLElement>('[data-doc-group]')].map((g) => g.dataset.docGroup ?? ''),
    links: [...s.querySelectorAll<HTMLAnchorElement>('a')].map((a) => ({
      text: a.textContent ?? '', href: a.getAttribute('href') ?? '', height: a.getBoundingClientRect().height,
    })),
    plain: [...s.querySelectorAll<HTMLElement>('.insp-doc-text')].map((e) => e.closest('[data-doc]')?.getAttribute('data-doc') ?? ''),
    specCut: label !== null && label.scrollWidth > label.clientWidth && getComputedStyle(label).textOverflow === 'ellipsis',
    specOneLine: label !== null && (lineH === 0 || label.getBoundingClientRect().height <= lineH * 1.5),
    overflow,
    sideScroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    docsDoor: card.querySelectorAll('[data-command="session-docs"]').length,
  };
}, SECTION);

describe.each(SKINS)('the card\'s Docs section in %s', (skin) => {
  for (const width of WIDTHS) {
    it(`at ${width}: folded with the full count; open, Specs then Plans, cut to one line, no sideways scroll; one read`, async () => {
      const { app, page, reads } = await open({ skin, theme: 'light', width });
      try {
        const folded = await measure(page);
        expect(folded.expanded, 'folded on arrival').toBe('false');
        expect(folded.links, 'folded: no rows').toEqual([]);
        expect(folded.docsDoor, 'no Docs door beside the section').toBe(0);
        const at = folded.order.indexOf('docs');
        expect(at, 'drawn').toBeGreaterThan(-1);
        expect(folded.order.slice(0, at), 'after Programme').toContain('programme');
        await page.locator(`${SECTION} .insp-fold`).click();
        await page.locator(`${SECTION} [data-doc-group]`).first().waitFor({ timeout: 10_000 });
        await page.evaluate(async () => { await document.fonts.ready; });
        const open = await measure(page);
        expect(open.expanded).toBe('true');
        expect(open.groups).toEqual(['Specs', 'Plans']);
        expect(open.links.map((l) => [l.text, l.href])).toEqual([
          [`${LONG} design`.replace(/-/g, ' '), `/docs/project-a/specs/${SPEC}`],
          ['See all', '/docs/project-a/programs/prog-a/'],
        ]);
        expect(open.plain, 'the plan on no branch is text').toEqual([`plans/${PLAN}`]);
        expect(open.specCut, 'the long title is cut with an ellipsis').toBe(true);
        expect(open.specOneLine, 'on one line').toBe(true);
        expect(open.links.every((l) => l.height >= 44), `the tap floor: ${JSON.stringify(open.links)}`).toBe(true);
        expect(open.overflow).toEqual([]);
        expect(open.sideScroll).toBe(0);
        for (let i = 0; i < 3; i++) await page.locator(`${SECTION} .insp-fold`).click();
        await page.waitForTimeout(300);
        expect(reads, 'one programme read, in the home project').toEqual(['/api/docs/project-a/programme']);
        expect(app.errors).toEqual([]);
      } finally {
        await app.ctx.close();
      }
    });
  }
});
