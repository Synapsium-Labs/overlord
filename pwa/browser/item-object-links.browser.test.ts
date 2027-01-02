// The item page's object references (desktop polish wave 275, D-9977), measured in a real Chrome over the production build at a
// phone's width and a desk's. One item of programme `prog-a` names a pull request, a commit, two runs and a document in its
// text. The pull request and the commit link into the programme's repository, read from the project list's measured linking
// cell: each opens in a NEW tab with no opener, and the item page stays where it was. The two runs and the document open in
// the console itself, each at its own address, and Back returns to the item. Only what a real browser shows is asserted: the
// anchors' attributes, the tab a click opens, `window.opener` in it, and the address after each follow. Every fixture is
// invented; the outside host is answered by an empty reply at the context, so nothing leaves the box.
//
//   CCRC_CHROME=$HOME/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome ./node_modules/.bin/vitest run --config vitest.browser.config.ts --maxWorkers=2 browser/item-object-links.browser.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { REFINED } from '@overlord/ui';
import { DOCS_RESPONSE_HEADERS } from '../../shared/docs';
import { COMMIT_A, treeResponse, treeOk } from '../test/docsFixtures';
import { withRunBinding } from '../test/runBindingFixture';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type DistServer, type OpenedApp } from './app';

const NOW = Date.now();
const MIN = 60_000;
const COMMIT = 'b00b4ab4a0';
const WHY = `Landed in PR #12 at ${COMMIT}. Review run 31 read it; run 30 built it. Notes: docs/superpowers/specs/a.md`;
const DOC_TEXT = '# Spec A\n\nBody.\n';
const BLOB = 'c'.repeat(40);

const session = (id: string, role: string): object => ({
  id, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: `/w/project-a/${id}`,
  workspace: id, name: id, status: 'busy', statusUpdatedAt: NOW - MIN, limits: null, dialogPending: false, version: null,
  model: null, effort: null, ultracode: false, branch: `ws/${id}`, ctxPct: 40, paneCols: null, tasks: null, pr: null,
  archivedAt: null, archivedBytes: null, held: null, hookState: null, askSummary: null, subagents: null, background: null,
  withCoordinator: null, lastEnd: null, hibernatedAt: null, bucket: 'working', bucketSince: NOW - 6 * MIN, unmeasured: [],
  started: true, child: { kind: 'none' }, role,
});
const run = (id: number): Record<string, unknown> => ({
  id, program: 'prog-a', programTitle: 'Programme A', wave: 1, waveOf: 2, project: 'project-a', homeProject: 'project-a',
  sessionId: 'prog-a-w1', workspace: 'prog-a-w1', branch: 'ws/prog-a-w1', state: 'working', kind: 'work', reviews: null,
  claimedBy: 'prog-a-coord', resumed: false, clearedAt: null, openedAt: NOW - 3_600_000, dispatchStartedAt: null,
  dispatchedAt: NOW - 3_000_000, closedAt: null, handoffCommit: null, items: { done: 0, total: 0 }, unreadMail: 0,
  health: { mailOutstanding: 0, mailParked: 0, mailReplayMax: 0, doneRejects: 0, lastRejectCode: null, briefQueued: false,
    clearError: null, coordKickoffPendingSince: null },
  childReclaim: null, reviewCap: null, hadChild: false,
});
const RUNS = [run(30), run(31)];
const SESSIONS = [session('prog-a-coord', 'coordinator'), session('prog-a-w1', 'child')];
const ITEM = {
  id: 1, program: 'prog-a', runId: null, kind: 'do', title: 'Check where the wave landed', why: WHY, how: [],
  options: null, recommended: null, recommendedWhy: null, neededBy: 'blocking', soonLabel: null, state: 'open', stale: false,
  raisedAt: NOW - 3 * 60 * MIN, tickedAt: null, closedAt: null, answer: null, note: null, secretSlot: null, secretSet: null,
  history: [{ at: NOW - 3 * 60 * MIN, act: 'raise', note: null }],
};
const WAITING = { items: [ITEM], cleared: [], goals: [] };
const record = (id: number): object => ({
  ok: true, run: RUNS.find((r) => r['id'] === id), events: [], reviewedBy: [], olderEvents: 0, brief: null, lastReport: null,
});
const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': { accounts: [], projected: null, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false }] },
    '/api/runs': RUNS, '/api/claims': [], '/api/waiting': { ok: true, waiting: WAITING },
    '/api/projects': { roots: ['/w'], projects: [{
      name: 'project-a', workdir: '/w/project-a',
      linking: {
        teamKey: null, override: null, mode: 'private', initiatives: 'on', linearOwner: null, ownsTeam: false,
        measured: { state: 'measured', visibility: 'private', slug: 'owner-a/repo-a', template: 'absent', at: 1 },
      },
    }] },
    '/api/runs/30/record': record(30), '/api/runs/31/record': record(31),
  },
  fleetFrames: [
    { type: 'fleet', sessions: withRunBinding(SESSIONS as never[], RUNS as never[]) }, { type: 'runs', runs: RUNS },
    { type: 'waiting', waiting: WAITING },
  ],
};

let server: DistServer | undefined;
let browser: Browser | undefined;
beforeAll(async () => {
  const executablePath = resolveChrome(); // throws on a box with no Chrome: red, never skipped
  const dist = sharedDist();
  server = await serveDist(dist);
  browser = await chromium.launch({ executablePath, headless: true });
}, 180_000);
afterAll(async () => {
  await browser?.close();
  await server?.close();
});

/** The docs routes of project-a answering: its listing holds `specs/a.md` and the read of that document answers its text (the rig of
 *  `docs-branch-fallback.browser.test.ts`). */
async function answerDocs(app: OpenedApp): Promise<void> {
  await app.ctx.route((u) => u.pathname.startsWith('/api/docs/'), async (route) => {
    if (route.request().method() !== 'GET') { await route.fulfill({ status: 204 }); return; }
    const url = new URL(route.request().url());
    let payload: unknown;
    if (url.pathname.endsWith('/tree')) payload = treeResponse(treeOk());
    else {
      payload = {
        ok: true, contentClass: 'markdown', from: 'ccd', show: {
          v: 1, verb: 'docs-show', ok: true, elapsedMs: 3, source: 'committed', section: 'specs', path: 'a.md',
          size: DOC_TEXT.length, sha256: BLOB.padEnd(64, '0'), encoding: 'utf8', text: DOC_TEXT, commit: COMMIT_A, blob: BLOB, onRef: 'contains',
        },
      };
    }
    await route.fulfill({ status: 200, headers: { ...DOCS_RESPONSE_HEADERS, 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(payload) });
  });
}

/** The item page, open at `width`, with the outside code host answered by an empty page before any click, so
 *  no request leaves the box. The reply must be a 200 page: a 204 makes Chrome drop the new tab, and the context never reports
 *  it (measured). */
async function openItem(width: number) {
  const app = await openApp(browser!, { skin: REFINED, theme: 'light', width }, FIXTURE);
  await answerDocs(app);
  await app.ctx.route('https://github.com/**', async (route) => { await route.fulfill({ status: 200, contentType: 'text/html', body: '' }); });
  await app.page.goto(`${server!.origin}/waiting/1`);
  await app.page.waitForSelector('.wi-detail', { timeout: 20_000 });
  return app;
}

const detail = (page: Page) => page.locator('.wi-detail');

describe.each([390, 1280] as const)('the item page\'s object references at %i', (width) => {
  it('a pull request and a commit link into the programme\'s repository, each opening a new tab with no opener', async () => {
    const { ctx, page } = await openItem(width);
    try {
      const itemUrl = page.url();
      const expected = [
        { name: 'PR #12', href: 'https://github.com/owner-a/repo-a/pull/12' },
        { name: COMMIT, href: `https://github.com/owner-a/repo-a/commit/${COMMIT}` },
      ];
      for (const { name, href } of expected) {
        const link = detail(page).getByRole('link', { name, exact: true });
        await link.first().waitFor({ timeout: 20_000 });
        expect(await link.count(), `${name}: one link`).toBe(1);
        expect(await link.getAttribute('href'), `${name}: href`).toBe(href);
        expect(await link.getAttribute('target'), `${name}: target`).toBe('_blank');
        expect(await link.getAttribute('rel'), `${name}: rel`).toContain('noopener');
      }
      for (const { name, href } of expected) {
        const [opened] = await Promise.all([ctx.waitForEvent('page'), detail(page).getByRole('link', { name, exact: true }).click()]);
        try {
          await opened.waitForLoadState();
          expect(opened.url(), `${name}: the new tab is at the link's address`).toBe(href);
          expect(await opened.evaluate(() => window.opener), `${name}: the new tab has no opener`).toBeNull();
        } finally { await opened.close(); }
        expect(page.url(), `${name}: the item page stays where it was`).toBe(itemUrl);
      }
    } finally { await ctx.close(); }
  }, 120_000);

  it('a run and a document open in the console, each at its own address, and Back returns to the item', async () => {
    const { ctx, page } = await openItem(width);
    try {
      const itemPath = new URL(page.url()).pathname;
      expect(itemPath).toBe('/waiting/1');
      const follows = [
        { name: 'Review run 31', path: '/runs/31' },
        { name: 'run 30', path: '/runs/30' },
        { name: 'docs/superpowers/specs/a.md', path: '/docs/project-a/specs/a.md' },
      ];
      for (const { name, path } of follows) {
        const link = detail(page).getByRole('link', { name, exact: true });
        await link.first().waitFor({ timeout: 20_000 });
        expect(await link.getAttribute('target'), `${name}: stays in the console`).toBeNull();
        await link.click();
        await page.waitForFunction((want) => location.pathname === want, path, { timeout: 30_000 });
        expect(new URL(page.url()).pathname, name).toBe(path);
        await page.goBack();
        await page.waitForFunction((want) => location.pathname === want, itemPath, { timeout: 30_000 });
        await page.waitForSelector('.wi-detail', { timeout: 20_000 });
        expect(new URL(page.url()).pathname, `${name}: Back`).toBe(itemPath);
      }
    } finally { await ctx.close(); }
  }, 180_000);
});
