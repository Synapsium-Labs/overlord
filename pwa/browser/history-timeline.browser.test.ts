// The session's History sheet as a vertical timeline (desktop polish wave 230; the session overview card design, section
// 2.8, "History becomes a timeline"), in a real Chrome over the production build. The sheet opens from the session
// header's More menu on a fixture journal of twenty events over three days, with one gap and two disagreements (a done
// row and a refused one):
//   * one line runs down the left and every event draws a dot on it, its colour by the event's outcome;
//   * a gap draws as a DASHED stretch of the line, with its span in words, never silence;
//   * a disagreement is marked at rest, a solid disc in the attention tone on its dot's corner, ringed in its row's
//     ground (the sheet's, or a hovered or pressed row's) and clear of the line, on a done dot and on a refused dot of
//     its own tone, and apart from its dot in forced colours;
//   * a tap, or Enter, opens an event in place, where what was observed and what was declared stand side by side, a
//     disagreement in the attention tone, and the exact time in plain view; the same control folds it again;
//   * the sheet opens scrolled to the newest event with its title still in view; only the timeline scrolls, never the
//     sheet's body, and with everything fitting nothing scrolls; nothing scrolls sideways at a phone or a desk;
//   * the line is drawn unbroken: past the day headings, under an opened row, under the pointer and a pressed row, with
//     no seam where two rows meet, at 390 and 1280 at 1x and at 390 at 1.5x;
//   * a focused row's ring is whole across the line, and the line runs through the focused row;
//   * the tap floor is read at every row: 44px (56px) on a phone or a touch screen, 32px (48px) at a desk with a mouse;
//   * Declared is drawn, and nothing scrolls sideways with rows open.
// `CCRC_SHOTS=<a directory>` keeps the pictures for the operator (closed, with one event opened, and folded again by
// Enter with its focus ring showing, at 390 and 1280, in both skins, the Phosphor and the light palette) and the
// characters the sheet draws at rest; that case asserts nothing a build before the timeline lacks, so the same file
// takes the "before" pictures on main.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/history-timeline.browser.test.ts )`.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type BrowserContext, type Locator, type Page, type Route } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@overlord/ui';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer } from './app';

const VIEWS: AppView[] = [REFINED, INSTRUMENT].flatMap((skin) => [390, 1280].map((width) => ({ skin, theme: PHOSPHOR, width })));
const SHOT_VIEWS: AppView[] = [REFINED, INSTRUMENT].flatMap((skin) => [PHOSPHOR, 'light'].flatMap((theme) =>
  [390, 1280].map((width) => ({ skin, theme, width }))));
const named = (v: AppView): string => `${v.skin}, ${v.theme}, ${v.width}px${v.scale === undefined ? '' : `, ${v.scale}x`}`;
// The line cases: the same views, and both skins at a phone's width on a 1.5x screen, where a row's edge falls between two
// device pixels (desktop polish wave 262, the seam between two rows).
const LINE_VIEWS: AppView[] = [...VIEWS, ...[REFINED, INSTRUMENT].map((skin) => ({ skin, theme: PHOSPHOR, width: 390, scale: 1.5 }))];
const PRESS_VIEWS: AppView[] = VIEWS.filter((v) => v.width < 900);
// The timeline's top edge (desktop polish wave 269, F14): a row passing under the sheet's title fades over this many CSS px
// (the stylesheet's `--sp-3`), and a focus ring reaches this far past a control (`outline-width + outline-offset`, base.css,
// read in the scroll case, never assumed).
const FADE_PX = 12;
const RING_REACH = 4;
// The most a faded edge row's peak may stand off the fade's own proportion, in RGB distance: measured at 6.4 on a pixel of
// the bare ground (the theme's own texture composites a little differently under a mask), against 45 to 365 for an unfaded row.
const MASK_SLACK = 12;
// The disagreement mark's case: the same views, and both skins at a phone's width on a 2x screen, where the mark's 7px disc
// falls on whole device pixels (desktop polish wave 269).
const MARK_VIEWS: AppView[] = [...VIEWS, ...[REFINED, INSTRUMENT].map((skin) => ({ skin, theme: PHOSPHOR, width: 390, scale: 2 }))];

// ---- the fixture: one session, neutral names ----------------------------------------------------------------------
const NOW_S = Math.floor(Date.now() / 1000);
const SESSION = {
  id: 'project-a-one', wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a/one',
  workspace: 'one', name: 'one', status: 'idle', statusUpdatedAt: null, limits: null, dialogPending: false,
  version: null, model: null, effort: null, ultracode: false, branch: 'ws/one', ctxPct: null, paneCols: null,
  tasks: null, pr: null, archivedAt: null, archivedBytes: null, held: null, hookState: null, askSummary: null,
  subagents: null, background: null, withCoordinator: null, lastEnd: null, hibernatedAt: null, bucket: 'idle',
  unmeasured: [], started: true, child: { kind: 'none' },
};

/** Twenty events over three local days, the newest a few minutes ago: two days ago, yesterday, and today, today's spread
 *  between this midnight and now so they stay on today whatever the hour. */
function journal(): { events: unknown[]; gaps: unknown[] } {
  const now = Date.now();
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const day = 86_400_000;
  const hour = 3_600_000;
  const todaySpan = Math.max(60_000, now - midnight - 120_000);
  const obsPane = { cg: 'pane', cgraw: '0::/app.slice/tmux-spawn-x.scope', pid: 100, ppid: 1, pane: 'cc-project-a-one', paneWhy: null, tty: true, ssh: null };
  const obsSupervisor = { cg: 'supervisor', cgraw: '0::/app.slice/claude-session@x.service', pid: 1, ppid: 1, pane: null, paneWhy: null, tty: false, ssh: null };
  const decCli = { surface: 'cli', actor: 'the operator', reason: null, crosspool: null };
  const decSup = { surface: 'supervisor', actor: null, reason: null, crosspool: null };
  const rows: [number, string, string, string | null, Record<string, unknown>?][] = [
    [midnight - 2 * day + 9 * hour, 'create', 'done', 'ws-add'],
    [midnight - 2 * day + 9 * hour + 60_000, 'claim', 'done', null],
    [midnight - 2 * day + 9 * hour + 120_000, 'start', 'done', 'start'],
    [midnight - 2 * day + 9 * hour + 180_000, 'supervise', 'done', 'supervise', { obs: obsSupervisor, dec: decSup }],
    [midnight - 2 * day + 13 * hour, 'hold', 'done', 'hold'],
    [midnight - 2 * day + 17 * hour, 'release', 'done', 'release'],
    [midnight - day + 8 * hour, 'swap', 'intent', 'swap'],
    // The disagreement: the supervisor passes no flags, so a `pwa` declaration from it does not corroborate.
    [midnight - day + 8 * hour + 30_000, 'swap', 'done', 'swap', { obs: obsSupervisor, dec: { surface: 'pwa', actor: null, reason: null, crosspool: null } }],
    [midnight - day + 10 * hour, 'hibernate', 'done', 'hibernate'],
    [midnight - day + 12 * hour, 'spawn', 'done', 'respawn'],
    // A second disagreement, on a refused row, whose dot is the mark's own tone: the mark's ring keeps it apart.
    [midnight - day + 15 * hour, 'archive', 'refused', 'ws-archive', { refusal: 'tip-unreadable', obs: obsSupervisor, dec: { surface: 'pwa', actor: null, reason: null, crosspool: null } }],
    [midnight - day + 15 * hour + 60_000, 'archive', 'failed', 'ws-archive'],
    [midnight - day + 20 * hour, 'rename', 'done', 'ws-rename'],
    [midnight + todaySpan * 0.05, 'ensure', 'done', 'ensure'],
    [midnight + todaySpan * 0.2, 'route', 'done', null],
    [midnight + todaySpan * 0.35, 'stop', 'intent', 'stop'],
    [midnight + todaySpan * 0.5, 'stop', 'done', 'stop'],
    [midnight + todaySpan * 0.65, 'start', 'done', 'start'],
    [midnight + todaySpan * 0.8, 'unknown', 'done', null, { badact: 'quarantine' }],
    [midnight + todaySpan, 'archive', 'done', 'ws-archive', { dec: { surface: 'cli', actor: 'the operator', reason: 'merged:#42', crosspool: null } }],
  ];
  const events = rows.map(([at, act, outcome, verb, over], i) => ({
    uid: `${at}.${100 + i}.1`, at: Math.round(at), act, badact: null, outcome, badoutcome: null, id: SESSION.id, tx: null,
    verb, refusal: null, detail: null, truncated: false, obs: obsPane, dec: decCli, meas: null, raw: '{}',
    gen: '1755000000000000000', ingestedAt: Math.round(at) + 500, ...over,
  }));
  // The detail is longer than a phone's panel line, so a panel that stops wrapping scrolls sideways.
  const gaps = [{
    at: midnight - day + 3 * hour, gen: '1755000000000000000', reason: 'shrank',
    detail: 'generation shrank below its cursor after the box rewrote its record; re-read from byte 0', lostFrom: 4_096, lostTo: 6_656,
  }];
  return { events, gaps };
}

const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': {
      accounts: [{
        wrapper: 'lane-a', five: 40, seven: 50, ts: NOW_S, fiveResetAt: NOW_S + 7_800, sevenResetAt: NOW_S + 259_800,
        fiveRolledOver: false, sevenRolledOver: false, disabled: false, authDead: false,
      }],
      projected: null,
      roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', pool: null, homeAble: true, hidden: false }],
    },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a' }] },
    '/api/runs': [], '/api/claims': [],
    '/api/lifecycle': journal(),
  },
  fleetFrames: [{ type: 'fleet', sessions: [SESSION] }],
};

/** The same session with a journal of four events today, which fits the sheet whole. */
const SHORT: AppFixture = {
  ...FIXTURE,
  api: { ...FIXTURE.api, '/api/lifecycle': { events: (journal().events as unknown[]).slice(-4), gaps: [] } },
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

/** The overview card's History row, clicked: the one door `openHistory` and `reopenHistory` both go through. */
async function clickHistoryRow(page: Page): Promise<void> {
  const row = page.locator('[data-section="overview"] [data-command="open-history"] >> visible=true');
  // The card's door: the handle on a phone, the header's Overview door at a desk, only while the card is not open.
  const cardDoor = page.locator('.chat-head [data-command="toggle-overview"], .chat .overview-handle');
  await cardDoor.first().waitFor({ state: 'attached', timeout: 20_000 });
  if (await page.locator('#overview[data-open="true"]').count() === 0) await cardDoor.locator('visible=true').first().click();
  await row.first().waitFor({ timeout: 20_000 });
  await row.first().click();
}

/** Open the session page, then its History sheet from the overview card's History row (the header's More menu until desktop
 *  polish wave 232; on a phone the card is a sheet, opened by its handle), and wait for the journal to draw. */
async function openHistory(view: AppView, fixture: AppFixture = FIXTURE) {
  const opened = await openApp(browser!, view, fixture);
  await opened.page.goto(`${server!.origin}/s/${SESSION.id}`);
  await opened.page.locator('.chat-strips').waitFor({ state: 'attached', timeout: 20_000 });
  const read = opened.page.waitForResponse((r) => new URL(r.url()).pathname === '/api/lifecycle', { timeout: 20_000 });
  await clickHistoryRow(opened.page);
  await read;
  const sheet = opened.page.locator('.sheet-panel').last();
  await sheet.getByText(/Archived|archived/).last().waitFor({ timeout: 20_000 });
  await opened.page.waitForTimeout(400); // the sheet's own open motion settles
  const scale = await opened.page.evaluate(() => devicePixelRatio);
  if (scale !== (view.scale ?? 1)) await opened.ctx.close(); // the case's own finally is not reached on this failure
  expect(scale, `${named(view)}: the device scale is the view's`).toBe(view.scale ?? 1);
  return { ...opened, sheet };
}

/** Close the open History sheet with Escape and open it again through the same door, with the second read of the journal held:
 *  each `/api/lifecycle` request is pushed onto `hold` unanswered, so the sheet draws while its history is still being read.
 *  The fixture's route for every API path is registered on the BrowserContext, and Playwright tries a page's routes before its
 *  context's, so this `page.route` takes the request ahead of the fixture's answer. The caller answers each held route.
 *  Answers the reopened sheet once its timeline is in the page and its opening motion has settled. */
async function reopenHistory(opened: { page: Page; ctx: BrowserContext }, hold: Route[]): Promise<Locator> {
  const { page } = opened;
  await page.keyboard.press('Escape');
  await page.locator('.htl-scroll').waitFor({ state: 'detached', timeout: 20_000 });
  await page.route((url) => url.pathname === '/api/lifecycle', (route) => { hold.push(route); });
  await clickHistoryRow(page);
  await page.locator('.htl-scroll').waitFor({ state: 'attached', timeout: 20_000 });
  await page.waitForTimeout(400); // the sheet's own open motion settles
  return page.locator('.sheet-panel').last();
}

/** What a person sees of a reopened sheet's timeline: where it stands against its end, whether its newest event and the
 *  sheet's title are in view, and what its scroll mark and top fade say. */
const readReopened = (sheet: Locator) => sheet.evaluate((el) => {
  const within = (r: DOMRect, box: DOMRect): boolean => r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
  const timeline = el.querySelector<HTMLElement>('.htl-scroll')!;
  const body = el.querySelector('.sheet-body')!;
  const last = [...el.querySelectorAll('.htl-event')].pop()?.getBoundingClientRect();
  const titleEl = [...el.querySelectorAll('h2, [id]')].find((n) => n.textContent === 'What happened here')!;
  const title = titleEl.getBoundingClientRect();
  return {
    scrollTop: timeline.scrollTop,
    max: timeline.scrollHeight - timeline.clientHeight,
    newest: last !== undefined && within(last, timeline.getBoundingClientRect()) && within(last, body.getBoundingClientRect()),
    title: titleEl.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }) && title.height > 0 && within(title, body.getBoundingClientRect()),
    mark: timeline.getAttribute('data-scrolled'),
    mask: getComputedStyle(timeline).maskImage,
    bodyOverflow: body.scrollHeight - body.clientHeight,
  };
});

const sideways = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** A box's height is laid out in 1/64 px units and read back through float32, so a height that is the floor can read a few
 *  millionths under it (55.99999237060547 against 56). 0.01 px is under one layout unit (1/64 = 0.0156 px), so a box a
 *  single layout unit short, and any real 1 px shortfall, still fails. */
const TAP_HAIR = 0.01;

/** Every event control is at least `floor.event` px tall and the gap's at least `floor.gap` (the tap floor, desktop polish
 *  wave 262). */
async function expectTapFloor(sheet: Locator, floor: { event: number; gap: number }, label: string): Promise<void> {
  const heights = await sheet.evaluate((el) => ({
    events: [...el.querySelectorAll('.htl-event .htl-head')].map((h) => h.getBoundingClientRect().height),
    gaps: [...el.querySelectorAll('.htl-gap .htl-head')].map((h) => h.getBoundingClientRect().height),
  }));
  expect(heights.events.length, `${label}: every event has a control`).toBe(20);
  expect(heights.gaps.length, `${label}: the gap has a control`).toBe(1);
  expect(Math.min(...heights.events), `${label}: every event control is at least ${floor.event}px tall`).toBeGreaterThanOrEqual(floor.event - TAP_HAIR);
  expect(Math.min(...heights.gaps), `${label}: the gap control is at least ${floor.gap}px tall`).toBeGreaterThanOrEqual(floor.gap - TAP_HAIR);
}

/** The colour a token resolves to inside the timeline, read off a probe, so a check can pin a tone and not only a
 *  difference (review fix round 1, F4). */
const tone = async (page: Page, token: string): Promise<string> => {
  const read = await page.evaluate((t) => {
    const htl = document.querySelector('.htl')!;
    // A token the timeline does not define makes `var(--x)` invalid at computed-value time, so the probe reads the
    // inherited ink instead, and a check against it would pass or fail for the wrong reason (wave 269, F16a).
    const defined = getComputedStyle(htl).getPropertyValue(t).trim() !== '';
    const probe = document.createElement('span');
    probe.style.color = `var(${t})`;
    htl.appendChild(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return { defined, colour };
  }, token);
  expect(read.defined, `${token} is defined in the timeline`).toBe(true);
  return read.colour;
};

// ---- the line, read from the pixels a person sees (desktop polish wave 262) --------------------------------------------
// A box-model read says where the line's boxes are; a person sees pixels. `lineColumn` takes real screenshots of the
// line's column down the whole timeline and gives every device row a line-ness `t`: 0 is the sheet's ground, 1 the line's
// own colour.

/** A row with `t` at or above this is line (S6). The plan's first setting was 0.9; the lowest `t` outside the dashed stretch
 *  and its edges measured 0.902 to 1.0 by view at the tip, under 0.92 in three of six, so it is the measured 0.85: a seam
 *  of main's measured 0.51 to 0.82 still fails it. */
const SEAM_T = 0.85;
type Rgb = [number, number, number];
type Where = 'between days' | 'under an opened panel' | 'between rows';
interface LineColumn {
  breaks: { at: number; length: number; where: Where }[];
  seams: { at: number; t: number }[];
  edgeSeams: { at: number; t: number }[];
  firstLine: number;
  lastLine: number;
  firstRowTop: number;
  lastRowBottom: number;
  dashGaps: number;
  lineRows: number;
  spanRows: number;
  lowestT: number;
}
interface RowPx { r: number; px: Rgb[]; t: number }
interface Geo { scale: number; lineLeft: number; lineW: number; line: Rgb; ground: Rgb; colour: string }
interface Geom {
  scrollTop: number; clientTop: number; clientH: number; scrollH: number;
  rows: { top: number; bottom: number; day: number; gap: boolean; detail: boolean }[];
  dots: [number, number][];
}

/** The red, green and blue of a computed colour (rgb(), rgba() or color(srgb …)), and its alpha. */
function parseColour(c: string): [number, number, number, number] {
  const n = (c.match(/-?[\d.]+/g) ?? []).map(Number);
  const k = c.startsWith('color(') ? 255 : 1;
  return [n[0]! * k, n[1]! * k, n[2]! * k, n[3] ?? 1];
}
const rgbOf = (c: string): Rgb => { const [r, g, b] = parseColour(c); return [r, g, b]; };
const distance = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

/** The name of the colour in `named` closest to `rgb`, by RGB distance. */
function nearest(rgb: readonly number[], named: Record<string, string>): string {
  let best = '';
  let bestD = Infinity;
  for (const [name, colour] of Object.entries(named)) {
    const d = distance(rgbOf(colour), rgb);
    if (d < bestD) { bestD = d; best = name; }
  }
  return best;
}

/** A PNG's pixels, decoded in the page. */
const decode = (page: Page, png: Buffer): Promise<{ width: number; height: number; rgb: number[] }> => page.evaluate(async (b64) => {
  const img = new Image();
  img.src = `data:image/png;base64,${b64}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, img.width, img.height).data;
  const rgb: number[] = [];
  for (let i = 0; i < d.length; i += 4) rgb.push(d[i]!, d[i + 1]!, d[i + 2]!);
  return { width: img.width, height: img.height, rgb };
}, png.toString('base64'));

/** The device pixel at a CSS point of the page, read from a 3 by 3 CSS px screenshot. */
async function pixelAt(page: Page, x: number, y: number): Promise<Rgb> {
  const k = await page.evaluate(() => devicePixelRatio);
  // The clip starts on a whole device pixel at 1x, 1.5x and 2x (an even CSS px), so no pixel is a blend of two.
  const x0 = 2 * Math.floor(x / 2);
  const y0 = 2 * Math.floor(y / 2);
  const img = await decode(page, await page.screenshot({ clip: { x: x0, y: y0, width: 3, height: 3 } }));
  const px = Math.min(img.width - 1, Math.floor((x - x0) * k));
  const py = Math.min(img.height - 1, Math.floor((y - y0) * k));
  const i = (py * img.width + px) * 3;
  return [img.rgb[i]!, img.rgb[i + 1]!, img.rgb[i + 2]!];
}

/** The pixel closest to `colour` in a 4 CSS px band that starts on the even CSS px at or above `y - 1.5` (so the band always
 *  holds `[y - 1.5, y + 0.5)` and can reach up to `y - 3.5`): a stroke of a ring that falls between two
 *  device rows (a 1.5x screen) blends into both of its edge rows, and `pixelAt` at one point can land on such an edge. A
 *  stroke covered by anything else shows no pixel of its colour in the band. */
async function strokeAt(page: Page, x: number, y: number, colour: string): Promise<Rgb> {
  const x0 = 2 * Math.floor(x / 2);
  const y0 = 2 * Math.floor((y - 1.5) / 2);
  const img = await decode(page, await page.screenshot({ clip: { x: x0, y: y0, width: 2, height: 4 } }));
  const px = Math.min(img.width - 1, Math.floor((x - x0) * (img.width / 2)));
  const want = rgbOf(colour);
  let best: Rgb = [0, 0, 0];
  let bestD = Infinity;
  for (let row = 0; row < img.height; row++) {
    const i = (row * img.width + px) * 3;
    const p: Rgb = [img.rgb[i]!, img.rgb[i + 1]!, img.rgb[i + 2]!];
    if (distance(p, want) < bestD) { bestD = distance(p, want); best = p; }
  }
  return best;
}

/** Where the line is, how wide, and in what colour, over what ground: from the element that draws it (the list's own
 *  `::before`, else the first event row's). */
async function lineGeo(page: Page): Promise<Geo> {
  const raw = await page.evaluate(() => {
    const htl = document.querySelector('.htl')!;
    const el = getComputedStyle(htl, '::before').content !== 'none' ? htl : document.querySelector('.htl .htl-event')!;
    const s = getComputedStyle(el, '::before');
    return { scale: devicePixelRatio, left: el.getBoundingClientRect().left + parseFloat(s.left), width: parseFloat(s.borderLeftWidth), colour: s.borderLeftColor };
  });
  const ground = rgbOf(await tone(page, '--bg-sheet'));
  const [r, g, b, a] = parseColour(raw.colour);
  const line: Rgb = [r * a + ground[0] * (1 - a), g * a + ground[1] * (1 - a), b * a + ground[2] * (1 - a)];
  return { scale: raw.scale, lineLeft: raw.left, lineW: raw.width, line, ground, colour: raw.colour };
}

/** The projection of a pixel onto the ground-to-line colour vector. */
function tOf(geo: Geo, rgb: readonly number[]): number {
  const d = geo.line.map((v, i) => v - geo.ground[i]!);
  const dd = d.reduce((n, v) => n + v * v, 0);
  return rgb.reduce((n, v, i) => n + (v - geo.ground[i]!) * d[i]!, 0) / dd;
}

/** The timeline's rows, its dots and its scroller, in CSS px of the scroller's content. */
const geometry = (page: Page): Promise<Geom> => page.evaluate(() => {
  const sc = document.querySelector<HTMLElement>('.htl-scroll')!;
  const clientTop = sc.getBoundingClientRect().top + sc.clientTop;
  const y = (v: number): number => v - clientTop + sc.scrollTop;
  const days = [...document.querySelectorAll('.htl-days > li')];
  return {
    scrollTop: sc.scrollTop, clientTop, clientH: sc.clientHeight, scrollH: sc.scrollHeight,
    rows: [...document.querySelectorAll('.htl .htl-event, .htl .htl-gap')].map((li) => {
      const r = li.getBoundingClientRect();
      return { top: y(r.top), bottom: y(r.bottom), day: days.findIndex((d) => d.contains(li)), gap: li.classList.contains('htl-gap'), detail: li.querySelector('.htl-detail') !== null };
    }),
    dots: [...document.querySelectorAll('.htl-dot')].map((d): [number, number] => { const r = d.getBoundingClientRect(); return [y(r.top), y(r.bottom)]; }),
  };
});

/** Scroll the timeline to `y` and wait two frames; answers the scrollTop it settled on. */
const scrollTo = (page: Page, y: number): Promise<number> => page.evaluate(async (v) => {
  const sc = document.querySelector<HTMLElement>('.htl-scroll')!;
  sc.scrollTop = v;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  return sc.scrollTop;
}, y);

/** The position of `head`'s row among the timeline's rows (`Geom.rows`). */
const rowIndex = (head: Locator): Promise<number> =>
  head.evaluate((el) => [...document.querySelectorAll('.htl .htl-event, .htl .htl-gap')].indexOf(el.closest('li')!));

/** The device rows of one screenshot of the line's column, from the CSS y `y0` (an even integer, in the viewport, so that it
 *  lands on a whole device pixel at 1x, 1.5x and 2x) down `h` CSS px. A row is keyed by its device row in the scroller's
 *  content, in the key space where a box edge at content y `c` is `round((c + clientTop) * scale)`: Chrome snaps an edge to
 *  the device grid in the viewport, so the key is the viewport row less the scroll, which a step of a whole device pixel
 *  shifts exactly. The two device rows at each edge of the clip are dropped. */
async function readRows(page: Page, geo: Geo, g: { scrollTop: number; clientTop: number }, y0: number, h: number): Promise<RowPx[]> {
  const k = geo.scale;
  const x0 = 2 * Math.floor(geo.lineLeft / 2) - 2;
  const w = 2 * Math.ceil((geo.lineLeft + geo.lineW - x0 + 2) / 2);
  const img = await decode(page, await page.screenshot({ clip: { x: x0, y: y0, width: w, height: 2 * Math.floor(h / 2) } }));
  const lo = Math.max(0, Math.floor((geo.lineLeft - x0) * k) - 1);
  const hi = Math.min(img.width - 1, Math.ceil((geo.lineLeft + geo.lineW - x0) * k));
  const base = Math.round(y0 * k) + Math.round(g.scrollTop * k);
  const out: RowPx[] = [];
  for (let i = 2; i < img.height - 2; i++) {
    const px: Rgb[] = [];
    for (let x = lo; x <= hi; x++) { const j = (i * img.width + x) * 3; px.push([img.rgb[j]!, img.rgb[j + 1]!, img.rgb[j + 2]!]); }
    out.push({ r: base + i, px, t: Math.max(...px.map((p) => tOf(geo, p))) });
  }
  return out;
}

/** True for a device row within 1.5 CSS px of a dot box. */
const dotRow = (geo: Geo, g: Geom) => (r: number): boolean => {
  const y = (r + 0.5) / geo.scale - g.clientTop;
  return g.dots.some(([a, b]) => y >= a - 1.5 && y <= b + 1.5);
};

/** The dash gaps of a dashed stretch: runs of rows with `t < 0.5` no longer than the gap measured on main, 4 CSS px (S4). */
function dashRunsOf(geo: Geo, g: Geom, rows: RowPx[]): { from: number; to: number; px: Rgb[][] }[] {
  const skip = dotRow(geo, g);
  const limit = Math.round(4 * geo.scale) + 1;
  const runs: { from: number; to: number; px: Rgb[][] }[] = [];
  let cur: { from: number; to: number; px: Rgb[][] } | null = null;
  for (const row of rows) {
    if (skip(row.r) || row.t >= 0.5) { cur = null; continue; }
    if (cur !== null && cur.to === row.r - 1) { cur.to = row.r; cur.px.push(row.px); } else { cur = { from: row.r, to: row.r, px: [row.px] }; runs.push(cur); }
  }
  return runs.filter((x) => x.to - x.from + 1 <= limit);
}

/** The whole column, scrolled through its height, read and sorted into breaks, seams and counts. */
async function lineColumn(page: Page): Promise<LineColumn> {
  const geo = await lineGeo(page);
  const k = geo.scale;
  const first = await geometry(page);
  const step = Math.max(50, Math.floor((first.clientH - 40) / 2) * 2);
  const maxScroll = Math.max(0, first.scrollH - first.clientH);
  const seen = new Map<number, RowPx>();
  for (let s = 0; ; s += step) {
    const at = Math.min(s, maxScroll);
    const scrollTop = await scrollTo(page, at);
    const g = await geometry(page);
    // Off its top the timeline fades its top FADE_PX by design (desktop polish wave 269); steps overlap by at least 40 px, so
    // after the 12 px band 28 px or more remain: what the band hides was read unfaded by the step before, and the read starts
    // under it.
    const y0 = 2 * Math.ceil((g.clientTop + (scrollTop > 0 ? FADE_PX : 0)) / 2);
    const rows = await readRows(page, geo, { scrollTop, clientTop: g.clientTop }, y0, Math.floor(g.clientTop + g.clientH - y0));
    // A content row seen by two steps keeps the lower of its two readings.
    for (const row of rows) { const was = seen.get(row.r); if (was === undefined || row.t < was.t) seen.set(row.r, row); }
    if (at >= maxScroll) break;
  }
  const g = await geometry(page);
  const skip = dotRow(geo, g);
  const gaps = g.rows.filter((x) => x.gap);
  const edgeKey = (c: number): number => Math.round((c + g.clientTop) * k);
  const inStretch = (r: number): boolean => gaps.some((x) => r >= edgeKey(x.top) && r < edgeKey(x.bottom));
  // A row is at a gap box's edge when its centre is within one device pixel of the edge's own position, which falls between
  // two device rows on a 1.5x screen (the faint pixel there is the edge's anti-aliasing, a (d) residual of the sub-pixel
  // mechanism, S4).
  const atGapEdge = (r: number): boolean => gaps.some((x) => Math.abs(r + 0.5 - (x.top + g.clientTop) * k) <= 1 || Math.abs(r + 0.5 - (x.bottom + g.clientTop) * k) <= 1);
  const firstRowTop = edgeKey(g.rows[0]!.top);
  // The device row of the last row's bottom pixel, so that a line that ends where the row does is at 0 from it.
  const lastRowBottom = edgeKey(g.rows[g.rows.length - 1]!.bottom) - 1;
  const all = [...seen.values()].sort((a, b) => a.r - b.r);
  const lineRowsAll = all.filter((x) => !skip(x.r) && x.t >= SEAM_T);
  const firstLine = lineRowsAll.length === 0 ? -1 : lineRowsAll[0]!.r;
  const lastLine = lineRowsAll.length === 0 ? -1 : lineRowsAll[lineRowsAll.length - 1]!.r;
  const within = all.filter((x) => x.r >= firstLine && x.r <= lastLine);
  const where = (from: number, to: number): Where => {
    const yTop = from / k - g.clientTop;
    const yBottom = (to + 1) / k - g.clientTop;
    const above = [...g.rows].reverse().find((x) => x.top <= yTop + 0.01);
    const below = g.rows.find((x) => x.top >= yBottom - 0.01);
    if (above !== undefined && below !== undefined && above.day !== below.day) return 'between days';
    return above?.detail === true ? 'under an opened panel' : 'between rows';
  };
  const out: LineColumn = {
    breaks: [], seams: [], edgeSeams: [], firstLine, lastLine, firstRowTop, lastRowBottom, dashGaps: 0, lineRows: 0, spanRows: 0, lowestT: Infinity,
  };
  const limit = Math.round(4 * k) + 1;
  let cur: { from: number; to: number; stretch: boolean } | null = null;
  const runs: { from: number; to: number; stretch: boolean }[] = [];
  for (const row of within) {
    if (skip(row.r)) { cur = null; continue; }
    const stretch = inStretch(row.r);
    const edge = atGapEdge(row.r);
    if (!stretch && !edge) out.lowestT = Math.min(out.lowestT, row.t);
    if (row.t < 0.5) {
      if (cur !== null && cur.to === row.r - 1 && cur.stretch === stretch) cur.to = row.r; else { cur = { from: row.r, to: row.r, stretch }; runs.push(cur); }
    } else {
      cur = null;
      if (!stretch && row.t < SEAM_T) (edge ? out.edgeSeams : out.seams).push({ at: row.r, t: row.t });
    }
  }
  for (const run of runs) {
    const length = run.to - run.from + 1;
    if (run.stretch && length <= limit) out.dashGaps += 1;
    else out.breaks.push({ at: run.from, length, where: where(run.from, run.to) });
  }
  for (let r = firstRowTop; r <= lastRowBottom; r++) {
    if (skip(r) || inStretch(r) || atGapEdge(r)) continue;
    out.spanRows += 1;
    const row = seen.get(r);
    if (row !== undefined && row.t >= SEAM_T) out.lineRows += 1;
  }
  return out;
}

/** The device rows of one timeline row's own box, read from one screenshot in the state the page is in now. */
async function readRow(page: Page, geo: Geo, idx: number): Promise<{ g: Geom; rows: RowPx[] }> {
  const g = await geometry(page);
  const row = g.rows[idx]!;
  const y0 = 2 * Math.floor((row.top - g.scrollTop + g.clientTop) / 2) - 4;
  const rows = await readRows(page, geo, g, y0, Math.ceil(row.bottom - row.top) + 12);
  const k = geo.scale;
  const from = Math.round((row.top + g.clientTop) * k);
  const to = Math.round((row.bottom + g.clientTop) * k);
  return { g, rows: rows.filter((x) => x.r >= from && x.r < to) };
}

/** Press and hold at a CSS point of the page; through the touch screen when the mouse's press does not hold `:active`. */
async function press(ctx: BrowserContext, page: Page, head: Locator, x: number, y: number): Promise<{ via: 'mouse' | 'touch'; release: () => Promise<void> }> {
  await page.mouse.move(x, y);
  await page.mouse.down();
  if (await head.evaluate((el) => el.matches(':active'))) {
    // Off the control before the button comes up, so the press ends without a tap that would open the row.
    return { via: 'mouse', release: async () => { await page.mouse.move(1, 1); await page.mouse.up(); } };
  }
  // The touch fallback has never run: `:active` holds under the mouse in every view measured; it stays for a Chrome where it does not.
  await page.mouse.up();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  return { via: 'touch', release: async () => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }); } };
}

/** A disagreeing row's mark (its control's `::after`) and its dot, in CSS px of the page: the mark's centre and right edge,
 *  the dot's centre. */
const markGeo = (row: Locator): Promise<{ cx: number; cy: number; right: number; dotX: number; dotY: number }> => row.evaluate((el) => {
  const head = el.querySelector('.htl-head')!;
  const s = getComputedStyle(head, '::after');
  const hr = head.getBoundingClientRect();
  const dot = el.querySelector('.htl-dot')!.getBoundingClientRect();
  const left = hr.left + parseFloat(s.left);
  const top = hr.top + parseFloat(s.top);
  return {
    cx: left + parseFloat(s.width) / 2, cy: top + parseFloat(s.height) / 2, right: left + parseFloat(s.width),
    dotX: dot.left + dot.width / 2, dotY: dot.top + dot.height / 2,
  };
});

/** Every device pixel within 1.5 CSS px of a CSS point of the page, read from one 6 by 6 CSS px screenshot (the clip starts on
 *  an even CSS px, so it lands on a whole device pixel at 1x, 1.5x and 2x). */
async function discPixels(page: Page, cx: number, cy: number): Promise<Rgb[]> {
  const x0 = 2 * Math.floor((cx - 1.5) / 2);
  const y0 = 2 * Math.floor((cy - 1.5) / 2);
  const img = await decode(page, await page.screenshot({ clip: { x: x0, y: y0, width: 6, height: 6 } }));
  const k = img.width / 6;
  const out: Rgb[] = [];
  for (let py = 0; py < img.height; py++) {
    for (let px = 0; px < img.width; px++) {
      if (Math.hypot(x0 + (px + 0.5) / k - cx, y0 + (py + 0.5) / k - cy) > 1.5) continue;
      const i = (py * img.width + px) * 3;
      out.push([img.rgb[i]!, img.rgb[i + 1]!, img.rgb[i + 2]!]);
    }
  }
  return out;
}

/** The colour a system colour keyword resolves to, read off a probe inside the timeline (as `tone` reads a token). */
const systemColour = (page: Page, keyword: string): Promise<string> => page.evaluate((k) => {
  const probe = document.createElement('span');
  probe.style.color = k;
  document.querySelector('.htl')!.appendChild(probe);
  const colour = getComputedStyle(probe).color;
  probe.remove();
  return colour;
}, keyword);

/** How far a keyboard focus ring reaches past its control, in CSS px: its `outline-width` plus its `outline-offset`, read off
 *  the first row's control while it shows a ring. Focus is asked to show it (`focusVisible`); a Chrome that ignores the
 *  option shows no ring, and the control is then reached by a real Tab from the sheet's close control (the keyboard path).
 *  Moves focus and so scrolls the timeline: read it last. */
async function ringReach(page: Page, sheet: Locator): Promise<number> {
  const first = sheet.locator('.htl-event .htl-head').first();
  await first.evaluate((el) => (el as HTMLElement).focus({ focusVisible: true } as FocusOptions));
  if (!await first.evaluate((el) => el.matches(':focus-visible'))) {
    await first.evaluate((el) => (el as HTMLElement).blur());
    const close = sheet.locator('.sheet-close').first();
    if (await close.count() > 0) await close.focus(); else await sheet.focus();
    for (let i = 0; i < 40 && !await first.evaluate((el) => el === document.activeElement); i++) await page.keyboard.press('Tab');
  }
  expect(await first.evaluate((el) => el.matches(':focus-visible')), "the first row's control shows a focus ring").toBe(true);
  return first.evaluate((el) => { const s = getComputedStyle(el); return parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset); });
}

describe('the History sheet is a vertical timeline (desktop polish wave 230)', () => {
  for (const view of VIEWS) {
    it(`${named(view)}: a line down the left, a dot per event coloured by its outcome, a gap as a dashed stretch`, async () => {
      const { ctx, page, sheet, errors } = await openHistory(view);
      try {
        const events = sheet.locator('.htl-event');
        expect(await events.count(), 'one row per event').toBe(20);
        // The line: drawn once, by the list itself, solid, down the left; no row draws a stretch of its own.
        const line = await sheet.locator('.htl').first().evaluate((el) => {
          const s = getComputedStyle(el, '::before');
          const rows = [...el.querySelectorAll('.htl-event, .htl-gap')].reduce((n, row) => n + row.getBoundingClientRect().height, 0);
          return { style: s.borderLeftStyle, width: parseFloat(s.borderLeftWidth), height: parseFloat(s.height), rows };
        });
        expect(line.style, 'the list draws the line, solid').toBe('solid');
        expect(line.width, 'the line is 2px wide').toBe(2);
        expect(line.height, 'the line is taller than its rows').toBeGreaterThan(line.rows - 1);
        const ownStretch = await events.evaluateAll((els) => els.map((el) => getComputedStyle(el, '::before').content).filter((c) => c !== 'none'));
        expect(ownStretch, 'no event row draws a stretch of the line of its own').toEqual([]);
        // The dots: one per event, a round mark drawn in its tone.
        const dots = await sheet.locator('.htl-event .htl-dot').evaluateAll((els) => els.map((el) => {
          const r = el.getBoundingClientRect();
          const s = getComputedStyle(el);
          return { w: r.width, h: r.height, colour: s.borderTopColor, radius: s.borderTopLeftRadius, outcome: el.closest('[data-outcome]')?.getAttribute('data-outcome') };
        }));
        expect(dots).toHaveLength(20);
        for (const d of dots) {
          expect(d.w, 'a dot is drawn').toBeGreaterThanOrEqual(8);
          expect(d.h).toBeGreaterThanOrEqual(8);
          expect(d.radius).not.toBe('0px');
        }
        const colourOf = (o: string): string => dots.find((d) => d.outcome === o)!.colour;
        expect(new Set(['done', 'refused', 'failed', 'intent'].map(colourOf)).size, 'four outcomes, four tones').toBe(4);
        // The gap: a dashed stretch of the same line, with its span said.
        const gap = sheet.locator('.htl-gap');
        expect(await gap.count()).toBe(1);
        const gapLine = await gap.evaluate((el) => {
          const s = getComputedStyle(el, '::before');
          return { style: s.borderLeftStyle, height: parseFloat(s.height) };
        });
        expect(gapLine.style, 'the gap is a dashed stretch').toBe('dashed');
        expect(gapLine.height).toBeGreaterThan(16);
        expect(await gap.locator('.htl-sentence').textContent()).toBe("Gap in the box's record · 3 kB lost");
        // A disagreement is marked at rest (review fix round 1, F2; a disc since wave 269): the control of each disagreeing
        // row, a done row and a refused one, draws a disc in the attention tone on its dot's corner, and no other row
        // draws one.
        const attention = await tone(page, '--status-attention-text');
        const ground = await tone(page, '--bg-sheet');
        const marks = await sheet.locator('.htl-event').evaluateAll((els) => els.map((el) => {
          const head = el.querySelector('.htl-head')!;
          const s = getComputedStyle(head, '::after');
          // The timeline's own line (a row's `::before` no longer draws, and reads `auto`).
          const htl = el.closest('.htl')!;
          const line = getComputedStyle(htl, '::before');
          // The mark's ring: the last box-shadow layer's colour and its spread, the last length it names (the layer before it
          // is the disc's inset fill, wave 269).
          const ring = /^.*(rgba?\([^)]*\))\s.*?(-?[\d.]+)px$/.exec(s.boxShadow);
          // The disc's fill: the first box-shadow layer, inset, its colour and its spread (wave 269, fix round 1, F4: the
          // border is 0 wide, so its colour says nothing about what is drawn).
          const fill = /^(rgba?\([^)]*\))((?:\s+-?[\d.]+px){4})\s+inset\b/.exec(s.boxShadow);
          const markLeft = head.getBoundingClientRect().left + parseFloat(s.left) - (ring === null ? 0 : parseFloat(ring[2]!));
          const lineRight = htl.getBoundingClientRect().left + parseFloat(line.left) + parseFloat(line.borderLeftWidth);
          return {
            corr: el.getAttribute('data-corr'), outcome: el.getAttribute('data-outcome'),
            drawn: s.content !== 'none' && parseFloat(s.width) > 0, fillColour: fill?.[1] ?? null,
            fillSpread: fill === null ? 0 : parseFloat(fill[2]!.trim().split(/\s+/).pop()!), radius: parseFloat(s.width) / 2,
            ringColour: ring?.[1] ?? null, ringSpread: ring === null ? 0 : parseFloat(ring[2]!), clearsLine: markLeft >= lineRight,
          };
        }));
        const drawn = marks.filter((m) => m.drawn);
        expect(drawn.map((m) => [m.corr, m.outcome]), 'a mark on each disagreement, a done row and a refused one').toEqual([
          ['disagrees', 'done'], ['disagrees', 'refused'],
        ]);
        for (const m of drawn) {
          expect(m.fillColour, 'the mark is filled in the attention tone').toBe(attention);
          expect(m.fillSpread, 'the fill reaches the centre of the disc').toBeGreaterThanOrEqual(m.radius);
          // Review fix round 2 (F13): a ring of the sheet's own ground keeps the mark apart from its dot, even a dot of
          // the mark's own tone, and the mark with its ring stays off the line.
          expect(m.ringColour, "the mark's ring is drawn in the sheet's ground").toBe(ground);
          expect(m.ringSpread, "the mark's ring is drawn").toBeGreaterThanOrEqual(1);
          expect(m.clearsLine, 'the mark and its ring stay off the line').toBe(true);
        }
        // Day headings, oldest first.
        expect(await sheet.locator('.htl-day').count(), 'three days, three headings').toBe(3);
        expect(await sheet.locator('.htl-day').last().textContent()).toBe('Today');
        expect(await sideways(page), 'the page has no sideways scroll').toBe(0);
        const inner = await sheet.evaluate((el) => {
          const scroller = [...el.querySelectorAll('*')].find((n) => n.scrollHeight > n.clientHeight + 1 && getComputedStyle(n).overflowY !== 'visible') ?? el;
          return scroller.scrollWidth - scroller.clientWidth;
        });
        expect(inner, 'the sheet has no sideways scroll').toBe(0);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    it(`${named(view)}: opens scrolled to the newest event, with the sheet's title still in view`, async () => {
      const { ctx, page, sheet, errors } = await openHistory(view);
      try {
        const seen = await sheet.evaluate((el) => {
          const within = (r: DOMRect, box: DOMRect): boolean => r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
          const last = [...el.querySelectorAll('.htl-event')].pop()!.getBoundingClientRect();
          const timeline = el.querySelector('.htl-scroll')!;
          const body = el.querySelector('.sheet-body')!.getBoundingClientRect();
          const titleEl = [...el.querySelectorAll('h2, [id]')].find((n) => n.textContent === 'What happened here')!;
          const title = titleEl.getBoundingClientRect();
          const sheetBody = el.querySelector('.sheet-body')!;
          return {
            newest: within(last, timeline.getBoundingClientRect()) && within(last, body),
            // `checkVisibility` with both options: a title hidden by `display`, `visibility` (or `content-visibility`) or made
            // transparent by `opacity` keeps a box that lies within the body, which a box read alone would call in view, and
            // the bare call catches `display` only (measured: it answers true for `visibility:hidden`, `opacity:0` and
            // `content-visibility:hidden`). Wave 269, F25.
            title: titleEl.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }) && title.height > 0 && within(title, body),
            scrolled: timeline.scrollTop,
            overflows: timeline.scrollHeight > timeline.clientHeight + 1,
            bodyOverflow: sheetBody.scrollHeight - sheetBody.clientHeight,
            scrollPadding: ['Top', 'Right', 'Bottom', 'Left'].map((side) => parseFloat(getComputedStyle(timeline)[`scrollPadding${side}` as 'scrollPaddingTop']) || 0),
            paddingBottom: parseFloat(getComputedStyle(timeline).paddingBottom) || 0,
          };
        });
        expect(seen.newest, 'the newest event is in view when the sheet opens').toBe(true);
        // Review fix round 1 (F8): the timeline scrolls on its own, so bringing the newest in leaves the title in view.
        expect(seen.title, "the sheet's title is in view when the sheet opens").toBe(true);
        expect(seen.overflows, 'twenty events overflow the timeline at this size').toBe(true);
        expect(seen.scrolled).toBeGreaterThan(0);
        // Review fix round 2 (F12, F15): only the timeline scrolls, the sheet's body never does, and a row brought in
        // by Tab keeps its focus ring's room from the scroller's edge.
        expect(seen.bodyOverflow, "the sheet's body has nothing to scroll").toBe(0);
        // Wave 269 (F22): the ring's reach is READ off the first control, and the four scroll paddings are held to it, the top
        // to the fade's height as well, so a row brought in at the top is clear of the fade and of its own ring.
        expect(await ringReach(page, sheet), "a focus ring reaches 4px past its control (the shared ring, base.css)").toBe(RING_REACH);
        const [top, right, bottom, left] = seen.scrollPadding as [number, number, number, number];
        expect(top, 'a row brought in at the top is clear of the fade and its ring').toBeGreaterThanOrEqual(FADE_PX + RING_REACH);
        expect(Math.min(right, bottom, left), 'the timeline keeps a focus ring of room on every side when it scrolls a row in').toBeGreaterThanOrEqual(RING_REACH);
        expect(seen.paddingBottom, "the timeline's foot keeps a ring's room").toBeGreaterThanOrEqual(RING_REACH);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    // Desktop polish wave 269 (F14): a row passing under the sheet's title is not sliced at the timeline's top edge; it fades
    // into the sheet's ground over `FADE_PX`, while the timeline is scrolled off its top, and only then.
    it(`${named(view)}: a row passing under the title fades into the timeline's edge, never sliced`, async () => {
      const { ctx, page, sheet, errors } = await openHistory(view);
      try {
        const scroller = sheet.locator('.htl-scroll');
        const maskOf = (): Promise<string> => scroller.evaluate((el) => getComputedStyle(el).maskImage);
        const edge = await scroller.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const top = r.top + el.clientTop;
          const cut = [...el.querySelectorAll('.htl-day, .htl-head')].filter((n) => {
            const b = n.getBoundingClientRect();
            return b.top < top - 0.01 && b.bottom > top + 0.01;
          }).length;
          return { top, left: r.left + el.clientLeft, width: el.clientWidth, scrolled: el.scrollTop, cut };
        });
        expect(edge.scrolled, 'the timeline opens scrolled').toBeGreaterThan(0);
        expect(edge.cut, 'a row is cut at the top edge at open (the fixture still exercises it)').toBeGreaterThan(0);
        // The 2 CSS px just under the clip top, the scroller's full width: nothing in them is drawn at full ink. A row's ink
        // stands hundreds of RGB units off the ground, so a bound of a few units would fail any fade that is linear over
        // `FADE_PX`; each pixel is instead held to the mask's own share of where the same pixel stands unfaded.
        const x0 = 2 * Math.ceil(edge.left / 2);
        const y0 = 2 * Math.ceil(edge.top / 2);
        const img = await decode(page, await page.screenshot({ clip: { x: x0, y: y0, width: 2 * Math.floor((edge.left + edge.width - x0) / 2), height: 2 } }));
        const ground = rgbOf(await tone(page, '--bg-sheet'));
        // The same pixels with the mask taken off: what the edge would show unfaded.
        const plainStyle = await page.addStyleTag({ content: '.htl-scroll { mask-image: none !important; }' });
        const plain = await decode(page, await page.screenshot({ clip: { x: x0, y: y0, width: img.width, height: 2 } }));
        await plainStyle.evaluate((el) => (el as Element).remove());
        const away = (px: { rgb: number[] }, i: number): number => distance([px.rgb[3 * i]!, px.rgb[3 * i + 1]!, px.rgb[3 * i + 2]!], ground);
        let ink = 0;
        let worst = Infinity;
        for (let row = 0; row < plain.height; row++) {
          // Per device row, by its peak: text and its anti-aliasing fall on different pixels with and without a mask, so a
          // pixel is not compared with its own twin. The mask's alpha at the bottom of the row is the most it lets through,
          // so the faded peak may stand that share of the unfaded peak off the ground.
          const alpha = Math.min(1, (y0 + (row + 1) * (2 / plain.height) - edge.top) / FADE_PX);
          let plainPeak = 0;
          let fadedPeak = 0;
          for (let c = 0; c < plain.width; c++) {
            plainPeak = Math.max(plainPeak, away(plain, row * plain.width + c));
            fadedPeak = Math.max(fadedPeak, away(img, row * img.width + c));
          }
          ink = Math.max(ink, plainPeak);
          worst = Math.min(worst, alpha * plainPeak + MASK_SLACK - fadedPeak);
        }
        expect(ink, 'the edge read holds ink to fade (the fixture still exercises it)').toBeGreaterThan(3 * MASK_SLACK);
        expect(worst, 'a row cut at the top edge fades into it (nothing drawn at full ink on the edge)').toBeGreaterThanOrEqual(0);
        expect(await maskOf(), "the timeline's top edge fades while scrolled").not.toBe('none');
        // The fade's length, read off the computed gradient (Chrome serialises it as `linear-gradient(rgba(0, 0, 0, 0),
        // rgb(0, 0, 0) 12px)`): its opaque stop stands `FADE_PX` down from the edge, so the scroll padding above is held
        // to the fade the stylesheet really draws.
        const stop = /^linear-gradient\(rgba\(0, 0, 0, 0\), rgb\(0, 0, 0\) ([\d.]+)px\)$/.exec(await maskOf());
        expect(stop, 'the mask is a gradient from transparent to opaque with one length').not.toBeNull();
        expect(parseFloat(stop![1]!), `the fade runs ${FADE_PX}px of the edge`).toBe(FADE_PX);
        // Back at its top the timeline has nothing passing under the title, and does not fade.
        await scrollTo(page, 0);
        expect(await maskOf(), 'at its top the timeline does not fade').toBe('none');
        expect(await scroller.getAttribute('data-scrolled'), 'at its top the timeline is not marked scrolled').toBeNull();
        // Forced colours (call 6213): the edge is plain there, whatever the scroll.
        await scrollTo(page, 1_000_000);
        expect(await scroller.getAttribute('data-scrolled'), 'scrolled to its end the timeline is marked scrolled').toBe('true');
        await page.emulateMedia({ forcedColors: 'active' });
        await page.waitForTimeout(200);
        try {
          expect(await maskOf(), "in forced colours the timeline's edge does not fade").toBe('none');
          expect(await scroller.getAttribute('data-scrolled'), 'still scrolled in forced colours').toBe('true');
        } finally {
          await page.emulateMedia({ forcedColors: 'none' });
        }
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    it(`${named(view)}: with everything fitting, nothing scrolls, the title in view`, async () => {
      const { ctx, page, sheet, errors } = await openHistory(view, SHORT);
      try {
        expect(await sheet.locator('.htl-event').count()).toBe(4);
        const seen = await sheet.evaluate((el) => {
          const body = el.querySelector('.sheet-body')!;
          const timeline = el.querySelector('.htl-scroll')!;
          const titleEl = [...el.querySelectorAll('h2, [id]')].find((n) => n.textContent === 'What happened here')!;
          const title = titleEl.getBoundingClientRect();
          const box = body.getBoundingClientRect();
          return {
            body: body.scrollHeight - body.clientHeight, timeline: timeline.scrollHeight - timeline.clientHeight,
            title: titleEl.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }) && title.height > 0 && title.top >= box.top - 1 && title.bottom <= box.bottom + 1,
          };
        });
        expect({ body: seen.body, timeline: seen.timeline }, 'neither the sheet nor the timeline has anything to scroll').toEqual({ body: 0, timeline: 0 });
        expect(seen.title, "the sheet's title is in view when everything fits").toBe(true);
        expect(await sheet.locator('.htl-scroll').evaluate((el) => getComputedStyle(el).maskImage), 'when everything fits nothing fades').toBe('none');
        await page.mouse.move(1, 1);
        const col = await lineColumn(page);
        expect(col.breaks, 'one stretch when everything fits').toEqual([]);
        expect(col.lineRows, 'the line covers the rows outright when everything fits').toBeGreaterThanOrEqual(col.spanRows - 2);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    // Desktop polish wave 274: a History sheet closed and opened again draws the journal it already holds while the journal is
    // read once more, and it opens at the newest event in that moment too, not only once the read lands. The read is held
    // here, so the position is read with it still pending.
    it(`${named(view)}: reopened with its history still being read, it opens at the newest event, its mark and fade agreeing`, async () => {
      const opened = await openHistory(view);
      const { ctx, page, errors } = opened;
      const held: Route[] = [];
      try {
        expect(await scrollTo(page, 0), 'the timeline is closed away from its end').toBe(0);
        const sheet = await reopenHistory(opened, held);
        const seen = await readReopened(sheet);
        expect(held.length, 'the history is being read again').toBeGreaterThan(0);
        expect(seen.max, 'twenty events overflow the timeline').toBeGreaterThan(0);
        expect(Math.abs(seen.scrollTop - seen.max), 'the reopened timeline is at its end while its read is pending').toBeLessThanOrEqual(1);
        expect(seen.newest, 'the newest event is in view').toBe(true);
        expect(seen.title, "the sheet's title is in view").toBe(true);
        expect(seen.bodyOverflow, "the sheet's body has nothing to scroll").toBe(0);
        expect(seen.mark, 'its mark agrees: scrolled').toBe('true');
        expect(seen.mask, 'and its top edge fades').not.toBe('none');
        // The read lands with one newer event, and the timeline goes to its new end once the new row renders.
        const more = journal();
        more.events.push({ ...(more.events.at(-1) as object), uid: 'landed-newer-event', at: Date.now() - 30_000, act: 'ensure', verb: 'ensure', outcome: 'done' });
        for (const route of held) await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(more) });
        await sheet.locator('.htl-event').nth(20).waitFor({ state: 'attached', timeout: 20_000 });
        const landed = await readReopened(sheet);
        expect(Math.abs(landed.scrollTop - landed.max), 'the landed read takes the timeline to its new end').toBeLessThanOrEqual(1);
        expect(landed.newest, 'the newly landed event is in view').toBe(true);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
      // A journal that fits, reopened with its read held: nothing scrolls, nothing fades, and no mark is set.
      const short = await openHistory(view, SHORT);
      const shortHeld: Route[] = [];
      try {
        const sheet = await reopenHistory(short, shortHeld);
        const seen = await readReopened(sheet);
        expect(shortHeld.length, 'the short history is being read again').toBeGreaterThan(0);
        expect({ scrollTop: seen.scrollTop, max: seen.max, mark: seen.mark, mask: seen.mask }, 'a reopened history that fits neither scrolls nor fades')
          .toEqual({ scrollTop: 0, max: 0, mark: null, mask: 'none' });
        expect(seen.title, "the sheet's title is in view").toBe(true);
        for (const route of shortHeld) await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SHORT.api['/api/lifecycle']) });
        expect(short.errors).toEqual([]);
      } finally {
        await short.ctx.close();
      }
    }, 120_000);

    it(`${named(view)}: a tap opens an event in place, observed and declared side by side, a disagreement in its own colour; Enter folds it`, async () => {
      const { ctx, page, sheet, errors } = await openHistory(view);
      try {
        const swap = sheet.locator('.htl-event').filter({ has: page.locator('.htl-sentence', { hasText: /^Account swapped$/ }) });
        expect(await swap.count()).toBe(1);
        const head = swap.locator('.htl-head');
        await expectTapFloor(sheet, view.width < 900 ? { event: 44, gap: 56 } : { event: 32, gap: 48 }, named(view));
        await head.click();
        expect(await head.getAttribute('aria-expanded')).toBe('true');
        const obs = await swap.locator('.htl-obs').boundingBox();
        const dec = await swap.locator('.htl-dec').boundingBox();
        expect(obs, 'observed is drawn').not.toBeNull();
        expect(dec, 'declared is drawn').not.toBeNull();
        expect(Math.abs(obs!.y - dec!.y), 'observed and declared on one line').toBeLessThan(4);
        expect(obs!.x + obs!.width, 'observed left of declared').toBeLessThanOrEqual(dec!.x + 1);
        const declared = swap.locator('.htl-dec');
        expect(await declared.isVisible(), 'Declared is drawn where a person can see it').toBe(true);
        expect(await declared.textContent(), 'Declared reads its label and the declaration').toBe('Declaredpwa');
        expect(await declared.evaluate((el) => getComputedStyle(el).color), 'Declared is in the secondary ink').toBe(await tone(page, '--ink-secondary'));
        // With an event and the gap both open, nothing scrolls sideways.
        await sheet.locator('.htl-gap .htl-head').click();
        const across = await sheet.evaluate((el) => {
          const t = el.querySelector('.htl-scroll')!; const b = el.querySelector('.sheet-body')!;
          return { timeline: t.scrollWidth - t.clientWidth, body: b.scrollWidth - b.clientWidth };
        });
        expect(across, 'with an event and the gap open, neither the timeline nor the sheet scrolls sideways').toEqual({ timeline: 0, body: 0 });
        const corr = swap.locator('.htl-corr');
        expect(await corr.getAttribute('data-corr')).toBe('disagrees');
        const colours = await page.evaluate(() => {
          const d = document.querySelector<HTMLElement>(".htl-corr[data-corr='disagrees']")!;
          return { corr: getComputedStyle(d).color, ground: getComputedStyle(d).backgroundColor };
        });
        // Pinned to the attention tone itself (review fix round 1, F4): a difference from the sentence's ink alone stays
        // true when the word falls back to the plain tertiary ink.
        expect(colours.corr, 'the disagreement wears the attention tone').toBe(await tone(page, '--status-attention-text'));
        expect(colours.corr).not.toBe(await tone(page, '--ink-tertiary'));
        expect(colours.ground).not.toBe('rgba(0, 0, 0, 0)');
        // The exact time, in plain view once the event is open (F3).
        const when = swap.locator('.htl-detail .htl-when');
        expect(await when.isVisible(), 'the exact time is drawn in the opened event').toBe(true);
        expect(await when.textContent()).toMatch(/^\d\d:\d\d · \d{1,2} [A-Z][a-z]{2} \d{4}$/);
        // Enter on the same control folds it again.
        await head.focus();
        await page.keyboard.press('Enter');
        expect(await head.getAttribute('aria-expanded')).toBe('false');
        expect(await swap.locator('.htl-detail').count()).toBe(0);
        expect(await sideways(page), 'the page has no sideways scroll').toBe(0);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  // A touch screen at a desk keeps the tap floor of a phone (desktop polish wave 262).
  for (const skin of [REFINED, INSTRUMENT]) {
    const view: AppView = { skin, theme: PHOSPHOR, width: 1280, touch: true };
    it(`${named(view)}: a touch screen at a desk keeps the tap floor`, async () => {
      const { ctx, sheet, errors } = await openHistory(view);
      try {
        await expectTapFloor(sheet, { event: 44, gap: 56 }, named(view));
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  // The line, drawn once (desktop polish wave 262): one unbroken line from the first row to the last, read from pixels.
  for (const view of LINE_VIEWS) {
    it(`${named(view)}: one line runs unbroken from the first row to the last, past the days, under an opened row and the pointer`, async () => {
      const { ctx, page, sheet, errors } = await openHistory(view);
      try {
        await page.mouse.move(1, 1);
        const geo = await lineGeo(page);
        // Layout reads, not pixel reads, by design: they pin the stylesheet's stated tone and position, which the pixel
        // reads below take as given.
        expect.soft(geo.colour, 'the line is drawn in the strong edge tone').toBe(await tone(page, '--edge-strong'));
        const centres = await page.evaluate(() => [...document.querySelectorAll('.htl .htl-dot')].map((d) => {
          const r = d.getBoundingClientRect();
          return r.left + r.width / 2;
        }));
        expect.soft(centres.length, 'the sheet has dots to centre the line on').toBeGreaterThan(0);
        expect.soft(Math.max(...centres.map((c) => Math.abs(geo.lineLeft + geo.lineW / 2 - c))), "the line's centre is the dots' centre").toBeLessThanOrEqual(0.25);
        const closed = await lineColumn(page); // at rest, the pointer off the sheet
        const kind = (c: LineColumn, w: Where) => c.breaks.filter((b) => b.where === w);
        expect.soft(kind(closed, 'between days'), '(a) the line runs past the day headings').toEqual([]);
        expect.soft(closed.seams, '(d) no seam where two rows meet').toEqual([]);
        expect.soft(kind(closed, 'between rows'), 'no other break in the line').toEqual([]);
        expect.soft(closed.edgeSeams.filter((x) => x.t < 0.6), 'an edge seam is only anti-aliasing (t >= 0.6)').toEqual([]);
        expect.soft(Math.abs(closed.firstLine - closed.firstRowTop), 'the line starts at the first row').toBeLessThanOrEqual(1);
        expect.soft(Math.abs(closed.lastLine - closed.lastRowBottom), 'the line ends at the last row').toBeLessThanOrEqual(1);
        expect.soft(closed.dashGaps, 'the gap is still a dashed stretch').toBeGreaterThanOrEqual(3);
        expect.soft(closed.lineRows, 'the line covers the rows outright').toBeGreaterThanOrEqual(closed.spanRows - 2);
        // Each day's heading text starts well clear of the line's right edge.
        const clear = await page.evaluate((lineRight) => [...document.querySelectorAll('.htl-day')].map((day) => {
          const range = document.createRange();
          range.selectNodeContents(day);
          return range.getBoundingClientRect().left - lineRight;
        }), geo.lineLeft + geo.lineW);
        expect.soft(Math.min(...clear), "a day heading's text is clear of the line").toBeGreaterThanOrEqual(8);
        // The line does not run through an intent ring: the ring's centre is the sheet's ground.
        const grounds = { ground: await tone(page, '--bg-sheet'), line: await tone(page, '--edge-strong'), ink: await tone(page, '--ink-secondary') };
        const intents = sheet.locator('.htl-event[data-outcome="intent"] .htl-dot');
        expect(await intents.count(), 'the fixture has intent rows').toBeGreaterThan(0);
        for (let i = 0; i < await intents.count(); i++) {
          await intents.nth(i).evaluate((el) => el.scrollIntoView({ block: 'center' }));
          await page.waitForTimeout(100);
          const box = (await intents.nth(i).boundingBox())!;
          expect.soft(nearest(await pixelAt(page, box.x + box.width / 2, box.y + box.height / 2), grounds), 'the line does not run through an intent ring').toBe('ground');
        }
        // B1: between the refused, disagreeing row's mark and its dot the mark's ring of the sheet's ground shows.
        const refused = sheet.locator('.htl-event[data-corr="disagrees"][data-outcome="refused"]');
        expect(await refused.count(), 'the fixture has a refused, disagreeing row').toBe(1);
        await refused.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await page.waitForTimeout(100);
        const between = await refused.evaluate((el) => {
          const dot = el.querySelector('.htl-dot')!.getBoundingClientRect();
          const head = el.querySelector('.htl-head')!;
          const s = getComputedStyle(head, '::after');
          const hr = head.getBoundingClientRect();
          const mark = { x: hr.left + parseFloat(s.left) + parseFloat(s.width) / 2, y: hr.top + parseFloat(s.top) + parseFloat(s.height) / 2 };
          return { x: (dot.left + dot.width / 2 + mark.x) / 2, y: (dot.top + dot.height / 2 + mark.y) / 2 };
        });
        expect.soft(
          nearest(await pixelAt(page, between.x, between.y), { ground: await tone(page, '--bg-sheet'), attention: await tone(page, '--status-attention-text') }),
          "the mark's ring stays between the mark and its dot",
        ).toBe('ground');
        // (c) at a desk the row under the pointer, and a hovered gap, keep the line.
        if (view.width >= 900) {
          await scrollTo(page, 0);
          const second = sheet.locator('.htl-event .htl-head').nth(1);
          const box = (await second.boundingBox())!;
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.waitForTimeout(250);
          const read = await readRow(page, geo, await rowIndex(second));
          const skip = dotRow(geo, read.g);
          const lit = read.rows.filter((x) => !skip(x.r));
          expect(lit.length, 'the hovered row was read').toBeGreaterThan(10);
          expect.soft(Math.min(...lit.map((x) => x.t)), '(c) the line is drawn under the pointer').toBeGreaterThanOrEqual(SEAM_T);
          // S7: a hovered gap, the gap closed: its dash gaps show the hover ground, never the sheet's.
          const sheetGround = await tone(page, '--bg-sheet');
          const hoverGround = await tone(page, '--bg-hover');
          expect.soft(distance(rgbOf(sheetGround), rgbOf(hoverGround)), "the hover ground is not the sheet's ground here").toBeGreaterThanOrEqual(6);
          const gapHead = sheet.locator('.htl-gap .htl-head');
          await gapHead.scrollIntoViewIfNeeded();
          const gb = (await gapHead.boundingBox())!;
          await page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2);
          await page.waitForTimeout(250);
          const gapRead = await readRow(page, geo, await rowIndex(gapHead));
          const dashes = dashRunsOf(geo, gapRead.g, gapRead.rows);
          expect.soft(dashes.length, 'a hovered gap stays dashed').toBeGreaterThanOrEqual(3);
          const wrong = dashes.flatMap((d) => d.px.flat()).filter((p) => nearest(p, { sheet: sheetGround, hover: hoverGround }) !== 'hover');
          expect.soft(wrong, 'a hovered gap stays dashed').toEqual([]);
        }
        // (b) with the disagreeing swap and the gap open, the pointer off the sheet.
        await page.mouse.move(1, 1);
        await sheet.locator('.htl-event').filter({ has: page.locator('.htl-sentence', { hasText: /^Account swapped$/ }) }).locator('.htl-head').click();
        await sheet.locator('.htl-gap .htl-head').click();
        await page.mouse.move(1, 1);
        await page.waitForTimeout(250);
        const opened = await lineColumn(page);
        expect.soft(kind(opened, 'under an opened panel'), '(b) the line runs under an opened row').toEqual([]);
        expect.soft(kind(opened, 'between days'), '(a) the line runs past the day headings (rows open)').toEqual([]);
        expect.soft(kind(opened, 'between rows'), 'no other break in the line (rows open)').toEqual([]);
        expect.soft(opened.seams, '(d) no seam where two rows meet (rows open)').toEqual([]);
        expect.soft(opened.edgeSeams.filter((x) => x.t < 0.6), 'an edge seam is only anti-aliasing (t >= 0.6) (rows open)').toEqual([]);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 180_000);

    it(`${named(view)}: a focused row's ring is whole across the line`, async () => {
      const { ctx, page, sheet, errors } = await openHistory(view);
      try {
        const geo = await lineGeo(page);
        const ringColours = { ring: await tone(page, '--accent'), line: await tone(page, '--edge-strong'), ground: await tone(page, '--bg-sheet') };
        const x = geo.lineLeft + geo.lineW / 2;
        const strokes = async (head: Locator): Promise<[string, string]> => {
          const box = (await head.boundingBox())!;
          const pt = await strokeAt(page, x, box.y - 3, ringColours.ring);
          const pb = await strokeAt(page, x, box.y + box.height + 3, ringColours.ring);
          return [nearest(pt, ringColours), nearest(pb, ringColours)];
        };
        // The line inside the focused control's own box: the control's ground must not cover it (its dot's rows aside).
        const insideLine = async (head: Locator): Promise<number> => {
          const read = await readRow(page, geo, await rowIndex(head));
          const skip = dotRow(geo, read.g);
          // The box's outermost device row at each end is left out: a row's edge can fall between two device pixels (the
          // first row's top does, at half a CSS px), and that row is the edge's anti-aliasing, not the control's ground.
          const lit = read.rows.slice(1, -1).filter((r) => !skip(r.r));
          expect(lit.length, 'the focused row was read').toBeGreaterThan(10);
          return Math.min(...lit.map((r) => r.t));
        };
        // The first row, reached by the keyboard from the sheet's close control.
        const heads = sheet.locator('.htl-event .htl-head');
        const first = heads.first();
        const close = sheet.locator('.sheet-close').first();
        if (await close.count() > 0) await close.focus(); else await sheet.focus();
        for (let i = 0; i < 40 && !await first.evaluate((el) => el === document.activeElement); i++) await page.keyboard.press('Tab');
        expect(await first.evaluate((el) => el === document.activeElement), 'Tab reaches the first row').toBe(true);
        expect(await first.evaluate((el) => el.matches(':focus-visible')), 'the first row shows a focus ring').toBe(true);
        await page.waitForTimeout(150);
        for (const stroke of await strokes(first)) expect.soft(stroke, 'the focus ring is whole across the line (first row)').toBe('ring');
        expect.soft(await insideLine(first), 'the line runs through a focused row').toBeGreaterThanOrEqual(SEAM_T);
        // A middle row, the 8th, focused after a key press, so it is a keyboard focus.
        await page.keyboard.press('Tab');
        const middle = heads.nth(7);
        await middle.focus();
        expect(await middle.evaluate((el) => el.matches(':focus-visible')), 'the middle row shows a focus ring').toBe(true);
        await page.waitForTimeout(150);
        for (const stroke of await strokes(middle)) expect.soft(stroke, 'the focus ring is whole across the line (a middle row)').toBe('ring');
        expect.soft(await insideLine(middle), 'the line runs through a focused row').toBeGreaterThanOrEqual(SEAM_T);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 120_000);
  }

  // S2: a pressed row is on its own ground, which must not cover the line; a pressed gap keeps its dashes.
  for (const view of PRESS_VIEWS) {
    it(`${named(view)}: the line is drawn under a pressed row, and a pressed gap stays dashed`, async () => {
      const { ctx, page, sheet, errors } = await openHistory(view);
      try {
        await page.mouse.move(1, 1);
        const geo = await lineGeo(page);
        await scrollTo(page, 0);
        const second = sheet.locator('.htl-event .htl-head').nth(1);
        const box = (await second.boundingBox())!;
        const held = await press(ctx, page, second, box.x + box.width / 2, box.y + box.height / 2);
        expect(await second.evaluate((el) => el.matches(':active')), 'the press holds :active').toBe(true);
        const read = await readRow(page, geo, await rowIndex(second));
        const skip = dotRow(geo, read.g);
        const lit = read.rows.filter((x) => !skip(x.r));
        expect(lit.length, 'the pressed row was read').toBeGreaterThan(10);
        expect.soft(Math.min(...lit.map((x) => x.t)), 'the line is drawn under a pressed row').toBeGreaterThanOrEqual(SEAM_T);
        await held.release();
        await page.mouse.move(1, 1);
        await page.waitForTimeout(150);
        // The gap, closed, pressed.
        const sheetGround = await tone(page, '--bg-sheet');
        const pressedGround = await tone(page, '--bg-pressed');
        expect.soft(distance(rgbOf(sheetGround), rgbOf(pressedGround)), "the pressed ground is not the sheet's ground here").toBeGreaterThanOrEqual(6);
        const gapHead = sheet.locator('.htl-gap .htl-head');
        await gapHead.scrollIntoViewIfNeeded();
        const gb = (await gapHead.boundingBox())!;
        const gapHeld = await press(ctx, page, gapHead, gb.x + gb.width / 2, gb.y + gb.height / 2);
        expect(await gapHead.evaluate((el) => el.matches(':active')), 'the gap press holds :active').toBe(true);
        const gapRead = await readRow(page, geo, await rowIndex(gapHead));
        const dashes = dashRunsOf(geo, gapRead.g, gapRead.rows);
        expect.soft(dashes.length, 'a pressed gap stays dashed').toBeGreaterThanOrEqual(3);
        const wrong = dashes.flatMap((d) => d.px.flat()).filter((p) => nearest(p, { sheet: sheetGround, pressed: pressedGround }) !== 'pressed');
        expect.soft(wrong, 'a pressed gap stays dashed').toEqual([]);
        await gapHeld.release();
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 120_000);
  }

  // The disagreement mark (desktop polish wave 269, F21, F23, F26): a solid disc, ringed in its own row's ground (the sheet's
  // at rest, the hover's or the press's under the pointer), and apart from its dot in forced colours. The two marked rows are
  // the done swap and the refused archive; each is read with the pointer off the sheet, and hovered (a desk only) and
  // pressed on its own control.
  for (const view of MARK_VIEWS) {
    it(`${named(view)}: the disagreement mark is a solid disc, ringed in its row's ground, and stays apart from its dot in forced colours`, async () => {
      const { ctx, page, sheet, errors } = await openHistory(view);
      try {
        await page.mouse.move(1, 1);
        const attention = rgbOf(await tone(page, '--status-attention-text'));
        const sheetGround = await tone(page, '--bg-sheet');
        const hoverGround = await tone(page, '--bg-hover');
        const pressedGround = await tone(page, '--bg-pressed');
        expect.soft(distance(rgbOf(sheetGround), rgbOf(hoverGround)), "the hover ground is not the sheet's ground here").toBeGreaterThanOrEqual(6);
        expect.soft(distance(rgbOf(sheetGround), rgbOf(pressedGround)), "the pressed ground is not the sheet's ground here").toBeGreaterThanOrEqual(6);
        const rows = (['done', 'refused'] as const).map((outcome) => ({ outcome, row: sheet.locator(`.htl-event[data-corr="disagrees"][data-outcome="${outcome}"]`) }));
        const centred = async (row: Locator) => {
          await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
          await page.waitForTimeout(150);
          return markGeo(row);
        };
        for (const { outcome, row } of rows) {
          expect(await row.count(), `the fixture has one ${outcome}, disagreeing row`).toBe(1);
          const head = row.locator('.htl-head');
          const label = `the ${outcome} row`;
          // F21: no hole at the mark's centre.
          const at = await centred(row);
          const stray = (await discPixels(page, at.cx, at.cy)).filter((p) => distance(p, attention) > 24);
          expect.soft(stray, `${label}: the mark is a solid disc (no hole at its centre)`).toEqual([]);
          // F23: the ring takes the ground of its own row, read 0.75 CSS px beside the mark's right edge. This hover and press
          // read proves the ring takes the row's ground; the at-rest "ring is drawn in the sheet's ground" assertion (the
          // first case) proves the ring is drawn at all.
          const ring = async (ground: string): Promise<string> => {
            const g = await markGeo(row);
            return nearest(await pixelAt(page, g.right + 0.75, g.cy), { sheet: sheetGround, row: ground });
          };
          const box = (await head.boundingBox())!;
          const px = box.x + box.width * 0.6;
          const py = box.y + box.height / 2;
          if (view.width >= 900) {
            await page.mouse.move(px, py);
            await page.waitForTimeout(250);
            expect.soft(await ring(hoverGround), `${label}: the mark's ring takes the hovered row's ground`).toBe('row');
            await page.mouse.move(1, 1);
            await page.waitForTimeout(150);
          }
          const held = await press(ctx, page, head, px, py);
          expect(await head.evaluate((el) => el.matches(':active')), `${label}: the press holds :active`).toBe(true);
          await page.waitForTimeout(150);
          expect.soft(await ring(pressedGround), `${label}: the mark's ring takes the pressed row's ground`).toBe('row');
          await held.release();
          await page.mouse.move(1, 1);
          await page.waitForTimeout(150);
        }
        // F26: in forced colours the mark stays apart from its dot, and is drawn.
        await page.emulateMedia({ forcedColors: 'active' });
        await page.waitForTimeout(200);
        try {
          const forced = { canvas: await systemColour(page, 'Canvas'), ink: await systemColour(page, 'CanvasText') };
          expect.soft(distance(rgbOf(forced.canvas), rgbOf(forced.ink)), 'Canvas and CanvasText read apart').toBeGreaterThanOrEqual(100);
          for (const { outcome, row } of rows) {
            const at = await centred(row);
            const between = await pixelAt(page, (at.cx + at.dotX) / 2, (at.cy + at.dotY) / 2);
            expect.soft(nearest(between, forced), `the ${outcome} row: in forced colours the mark stays apart from its dot`).toBe('canvas');
            expect.soft(nearest(await pixelAt(page, at.cx, at.cy), forced), `the ${outcome} row: in forced colours the mark is drawn`).toBe('ink');
          }
        } finally {
          await page.emulateMedia({ forcedColors: 'none' });
        }
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 180_000);
  }

  // The pictures, and the characters drawn at rest: nothing asserted that the build before the timeline lacks.
  it.skipIf(!process.env.CCRC_SHOTS)('pictures for the operator, closed and with one event opened', async () => {
    const shots = process.env.CCRC_SHOTS!;
    const chars: Record<string, number> = {};
    for (const view of SHOT_VIEWS) {
      const { ctx, page, sheet } = await openHistory(view);
      try {
        const tag = `${view.skin}-${view.theme}-${view.width}`;
        // The characters DRAWN: the sheet's rendered text, less what only a screen reader hears.
        chars[tag] = await sheet.evaluate((el) => {
          const count = (s: string | null | undefined): number => (s ?? '').replace(/\s+/g, '').length;
          const heard = [...el.querySelectorAll('.sr-only')].reduce((n, s) => n + count(s.textContent), 0);
          return count((el as HTMLElement).innerText) - heard;
        });
        await page.screenshot({ path: path.join(shots, `history-${tag}-closed.png`) });
        const head = sheet.locator('.htl-head').filter({ hasText: /Account swapped/ });
        if (await head.count() > 0) {
          await head.first().click();
          await page.waitForTimeout(200);
          await head.first().scrollIntoViewIfNeeded();
        }
        await page.screenshot({ path: path.join(shots, `history-${tag}-opened.png`) });
        // Folded again with Enter on its focused control: the focus ring beside the line.
        if (await head.count() > 0) {
          await head.first().press('Enter');
          await page.waitForTimeout(200);
          await page.screenshot({ path: path.join(shots, `history-${tag}-focused.png`) });
        }
      } finally {
        await ctx.close();
      }
    }
    writeFileSync(path.join(shots, 'history-characters.json'), `${JSON.stringify(chars, null, 2)}\n`);
  }, 240_000);
}, 60_000);
