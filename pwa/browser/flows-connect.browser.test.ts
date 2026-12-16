// Kit wave 18 (Flows W5b) in a real Chrome over the production build: connecting two steps on the editor's diagram by a pointer
// drag from an outcome's handle and by the keyboard twin, the live dots of the programmes standing on a step, and the kind
// swatches (`plans/2026-12-15-kit-flows-w5b.md`, Task 8; `flows/FlowDiagram.tsx`, `flows/flowCanvas.ts`, `flows/flows.css`).
// The builder measured pointer capture, touch and CSS animation only in jsdom, which has none of them; this is the walk the plan
// owed, on the pattern of `flows-move.browser.test.ts` (Flows wave 5a), whose fixture, routes and helpers it copies. Every read
// is answered from a fixture (`/api/flows/1`, its programmes), and neutral names only: the repository is public.
//
// The fixture flow is the shipped skeleton with three more steps on the build part of the wave (an instruction, a skill and an
// attested gate), so all four kinds are on the page and the kind swatches can be compared; it is checked with `validateFlow`
// and laid out in one column, 96 px apart, so a step and the step it is connected to are in one screen at both widths. (The
// swatches' fills are read from the four steps' own computed style, and from the four tokens the way the page resolves them.)
//
// At 1440 x 900 (a desk), light and dark:
// - a mouse drag from an outcome's handle to another step connects it: the arrow is redrawn to the new step, the old one is
//   gone, the handle's name says where it leads, the status line reads it, the connecting step is selected, and nothing is saved;
// - the keyboard twin: Enter on the handle, the status line says what it waits for, Escape cancels it, and Enter again then a
//   press of the step connects it, with focus back on the handle;
// - a mouse drag that starts at a step's centre still moves the step, and starts no connection (the handles' 12 px hit circles
//   overlap the step's bottom 12 px: Task 6's review);
// - with the flow pinned, a programme's dot is on its step and breathes (its opacity moves between two reads), the dot on the
//   end step is still and in another hue, and under `prefers-reduced-motion: reduce` no dot animates;
// - every kind swatch's computed fill is its kind's token and differs from the other three.
// At 390 x 844 (a phone, touch), light and dark:
// - a touch drag from a handle to a step connects it in the phone emulation; each touchmove of it is held, the browser takes no
//   pan (no pointercancel), and neither the page nor the diagram's own box scrolls.
// A walk on a real phone is not made here (the task note names it as a known limit).
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> CCRC_SHOTS=<a directory> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/flows-connect.browser.test.ts )`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Locator, type Page } from 'playwright-core';
import { PHOSPHOR } from '@overlord/ui';
import { BLOCK_KINDS, skeletonFlowDoc, validateFlow, type FlowAnswer, type FlowBlock, type FlowDoc, type FlowProgrammeRow } from '../../shared/flows';
import { STEP_H, STEP_W } from '../src/flows/flowCanvas';
import { FLOW_CONNECT_CANCELLED, FLOW_CONNECT_MISSED, flowConnectedWords, flowConnectingWords, flowDraggingWords, flowHandleName, stepButtonName } from '../src/flows/flowWords';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type DistServer } from './app';

const SKELETON = skeletonFlowDoc('Flow A');
const PITCH = 96;
const X0 = 24;
const PLAN: FlowBlock = { id: 'plan-work', kind: 'instruction', title: 'Plan the work', role: 'worker', prompt: 'Plan it.', outcomes: ['done'], at: { x: 0, y: 0 } };
const BUILD: FlowBlock = { id: 'write-code', kind: 'skill', title: 'Write the code', role: 'worker', skill: 'test-driven-development', outcomes: ['done'], at: { x: 0, y: 0 } };
const CHECKS: FlowBlock = { id: 'checks-pass', kind: 'gate', title: 'Checks pass', role: 'worker', gate: { kind: 'attested' }, outcomes: ['passed', 'failed'], at: { x: 0, y: 0 } };

/** The skeleton with the instruction, the skill and the gate between dispatch and verify, in one column, a step every 96 px. */
function fixtureDoc(): FlowDoc {
  const byId = new Map(SKELETON.blocks.map((b) => [b.id, b]));
  const order = [byId.get('open-wave')!, byId.get('dispatch')!, PLAN, BUILD, CHECKS, byId.get('verify')!, byId.get('review')!, byId.get('close-wave')!, byId.get('end')!];
  const blocks = order.map((b, i) => ({ ...b, at: { x: X0, y: X0 + i * PITCH } }));
  const edges = [
    ...SKELETON.edges.filter((e) => !(e.from === 'dispatch' && e.outcome === 'dispatched')),
    { from: 'dispatch', outcome: 'dispatched', to: PLAN.id },
    { from: PLAN.id, outcome: 'done', to: BUILD.id },
    { from: BUILD.id, outcome: 'done', to: CHECKS.id },
    { from: CHECKS.id, outcome: 'passed', to: 'verify' },
    // Back to the skill, so the instruction's arrow is never half of a pair (a pair of arrows runs in two lanes, 10 px off).
    { from: CHECKS.id, outcome: 'failed', to: BUILD.id },
  ];
  return { ...SKELETON, blocks, edges };
}
const DOC: FlowDoc = fixtureDoc();
const block = (id: string): FlowBlock => DOC.blocks.find((b) => b.id === id)!;
const [PLANNED, BUILT, CHECKED, ENDED] = [block(PLAN.id), block(BUILD.id), block(CHECKS.id), block('end')];
const SUMMARY = { id: 1, title: 'Flow A', source: null, updatedAt: 1, latestVersion: null };
const ROWS: FlowProgrammeRow[] = [
  { slug: 'programme-a', title: 'Programme A', version: 1, position: { blockId: PLAN.id, why: 'a coordinator reported it' } },
  { slug: 'programme-b', title: 'Programme B', version: 1, position: { blockId: PLAN.id, why: 'a coordinator reported it' } },
  { slug: 'programme-c', title: 'Programme C', version: 1, position: { blockId: 'end', why: 'a coordinator reported it' } },
];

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

const sideways = (): number => document.documentElement.scrollWidth - document.documentElement.clientWidth;

async function openEditor(width: number, theme: string, opts: { pinned?: boolean } = {}) {
  const fixture: AppFixture = {
    fleetFrames: [{ type: 'fleet', sessions: [] }],
    api: { '/health': { ok: true, build: null, caps: [] } },
  };
  const opened = await openApp(browser!, { skin: 'refined', theme, width }, fixture);
  const writes: { method: string; path: string; body: unknown }[] = [];
  const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  const answer = (): FlowAnswer => ({
    flow: { ...SUMMARY, ...(opts.pinned === true ? { pinnedBy: ROWS.length } : {}) }, draft: { ok: true, doc: DOC }, problems: [], versions: [],
  });
  await opened.ctx.route('**/api/flows/1', (route) => route.fulfill(json(answer())));
  await opened.ctx.route('**/api/flows/1/**', async (route) => {
    const req = route.request();
    const body: unknown = req.postData() === null ? undefined : JSON.parse(req.postData()!);
    writes.push({ method: req.method(), path: new URL(req.url()).pathname, body });
    await route.fulfill(json({ ok: true, problems: [] }));
  });
  // Registered after the catch-all above, so it answers first: the programmes read is no write.
  await opened.ctx.route('**/api/flows/1/programmes', (route) => route.fulfill(json({ programmes: ROWS })));
  await opened.page.goto(server!.origin + '/flows/1');
  await opened.page.waitForSelector('.flow-movable', { timeout: 20_000 });
  await opened.page.evaluate(async () => { await document.fonts.ready; });
  await opened.page.waitForTimeout(250);
  return { ...opened, writes };
}

const stepOf = (page: Page, b: FlowBlock): Locator => page.getByRole('button', { name: stepButtonName(b), exact: true });
const handleOf = (page: Page, b: FlowBlock, outcome: string, leadsTo: FlowBlock): Locator =>
  page.getByRole('button', { name: flowHandleName(outcome, b.title, leadsTo.title), exact: true });
const placeOf = async (step: Locator): Promise<string | null> => step.getAttribute('transform');
const at = (x: number, y: number): string => `translate(${x},${y})`;
/** The diagram's own status line: the paragraph right under its picture. */
const status = (page: Page): Locator =>
  page.locator('svg[aria-label="The flow\'s diagram"]').locator('xpath=ancestor::div[1]/following-sibling::p[@role="status"]');
/** Vitest's `expect` has no locator matchers: these poll a count and a text until the page says it. */
const hasCount = (loc: Locator, n: number, why?: string) => expect.poll(() => loc.count(), why === undefined ? {} : { message: why }).toBe(n);
const says = (loc: Locator, text: string, why?: string) => expect.poll(() => loc.textContent(), why === undefined ? {} : { message: why }).toBe(text);
/** The outline's row for a step: its text starts with the title. */
const rowOf = (page: Page, title: string): Locator => page.locator('.flow-step').filter({ hasText: new RegExp(`^${title}`) });
const activeName = (page: Page): Promise<string | null> => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? null);

/** The arrows that leave the point (x, y) of the diagram, as the page draws them: the `d` of each curve (it starts at the
 *  source's port and ends at the target's). */
const arrowsFrom = (page: Page, x: number, y: number): Promise<string[]> => page.evaluate(([px, py]) =>
  [...document.querySelectorAll('svg[aria-label="The flow\'s diagram"] g[aria-hidden="true"] > path')]
    .map((p) => p.getAttribute('d') ?? '').filter((d) => d.startsWith(`M${px},${py} `)), [x, y] as const);
/** Where the first arrow ends: the target's port (the top of the step it leads to, in this column). */
const endOf = (d: string): string => d.slice(d.lastIndexOf(' ') + 1);
/** A step's top port and a step's bottom port, in the diagram's own pixels. */
const portsOf = (b: FlowBlock) => ({ top: `${b.at.x + STEP_W / 2},${b.at.y}`, bottomX: b.at.x + STEP_W / 2, bottomY: b.at.y + STEP_H });

/** Scrolls the page so both boxes are in the window at once (a connection needs a source and a target on screen). */
async function bring(page: Page, a: Locator, b: Locator): Promise<void> {
  // The source in the middle of the window, by whichever box scrolls (the page or the app's own pane); the target is a
  // step or two away.
  await a.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const vh = page.viewportSize()!.height;
  await page.waitForTimeout(100);
  for (const box of [(await a.boundingBox())!, (await b.boundingBox())!]) {
    expect(box.y, 'the source and the target are both in the window').toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(vh);
  }
}
const centre = (box: { x: number; y: number; width: number; height: number }): [number, number] => [box.x + box.width / 2, box.y + box.height / 2];

const shoot = async (page: Page, name: string): Promise<void> => {
  const shots = process.env['CCRC_SHOTS'];
  if (shots !== undefined && shots !== '') await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
};

it('the fixture flow keeps every rule, holds all four kinds, and lays its steps on the grid in one column', () => {
  expect(validateFlow(DOC)).toEqual([]);
  expect(new Set(DOC.blocks.map((b) => b.kind))).toEqual(new Set(BLOCK_KINDS));
  for (const b of DOC.blocks) { expect(b.at.x % 8).toBe(0); expect(b.at.y % 8).toBe(0); }
  // The arrow the walk replaces, and the step it will point at.
  expect(DOC.edges).toContainEqual({ from: PLAN.id, outcome: 'done', to: BUILD.id });
});

describe.each([{ theme: 'light' }, { theme: PHOSPHOR }])('connecting at 1440 px, $theme', ({ theme }) => {
  const width = 1440;

  it('a mouse drag from a handle to another step connects it: the arrow is redrawn, the words say so, nothing is saved', async () => {
    const { ctx, page, errors, writes } = await openEditor(width, theme);
    try {
      const handle = handleOf(page, PLANNED, 'done', BUILT);
      const target = stepOf(page, CHECKED);
      await bring(page, handle, target);
      const { bottomX, bottomY } = portsOf(PLANNED);
      const before = await arrowsFrom(page, bottomX, bottomY);
      expect(before.map(endOf), 'the arrow leads to the step it is connected to').toEqual([portsOf(BUILT).top]);
      const [hx, hy] = centre((await handle.boundingBox())!);
      const [tx, ty] = centre((await target.boundingBox())!);
      await page.mouse.move(hx, hy);
      await page.mouse.down();
      await page.mouse.move(hx + 20, hy + 40, { steps: 3 });
      await hasCount(page.locator('.flow-link-line'), 1, 'a dashed line follows the pointer while it drags');
      await says(status(page), flowDraggingWords('done', PLAN.title), 'the status line says what the drag does');
      await page.mouse.move(tx, ty, { steps: 6 });
      await page.mouse.up();
      await hasCount(handleOf(page, PLANNED, 'done', CHECKED), 1, 'the handle names the new step');
      await expect.poll(() => arrowsFrom(page, bottomX, bottomY).then((ds) => ds.map(endOf))).toEqual([portsOf(CHECKED).top]);
      await says(status(page), flowConnectedWords('done', PLAN.title, CHECKS.title));
      await hasCount(page.locator('.flow-link-line'), 0);
      expect(await rowOf(page, PLAN.title).getAttribute('aria-pressed'), 'the step that was connected is the selected one').toBe('true');
      expect(await rowOf(page, CHECKS.title).getAttribute('aria-pressed'), 'the click a drag ends with selects nothing else').toBe('false');
      expect(await activeName(page), 'focus is on the handle again').toBe(await handleOf(page, PLANNED, 'done', CHECKED).getAttribute('aria-label'));
      expect(await placeOf(stepOf(page, PLANNED)), 'a connection moves no step').toBe(at(PLANNED.at.x, PLANNED.at.y));
      await expect.poll(() => page.getByText('unsaved changes', { exact: true }).isVisible()).toBe(true);
      expect(writes, 'a connection is an unsaved change, nothing is sent').toEqual([]);
      expect(await page.evaluate(sideways), 'sideways scroll').toBe(0);
      await shoot(page, `flows-connect-drag-${width}-${theme}`);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('a drag released over no step connects nothing and says so', async () => {
    const { ctx, page, errors } = await openEditor(width, theme);
    try {
      const handle = handleOf(page, PLANNED, 'done', BUILT);
      await bring(page, handle, stepOf(page, CHECKED));
      const [hx, hy] = centre((await handle.boundingBox())!);
      await page.mouse.move(hx, hy);
      await page.mouse.down();
      await page.mouse.move(hx + 300, hy + 20, { steps: 5 });
      await page.mouse.up();
      await says(status(page), FLOW_CONNECT_MISSED);
      await hasCount(handleOf(page, PLANNED, 'done', BUILT), 1, 'the arrow still leads where it did');
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('the keyboard twin: Enter on the handle waits, Escape cancels, Enter then a press of the step connects', async () => {
    const { ctx, page, errors, writes } = await openEditor(width, theme);
    try {
      const handle = handleOf(page, PLANNED, 'done', BUILT);
      const target = stepOf(page, CHECKED);
      await bring(page, handle, target);
      await page.keyboard.press('Shift');   // a keyboard focus (`:focus-visible`), as a Tab would give
      await handle.focus();
      await page.keyboard.press('Enter');
      await says(status(page), flowConnectingWords('done', PLAN.title));
      expect(await handle.getAttribute('aria-pressed')).toBe('true');
      await page.keyboard.press('Escape');
      await says(status(page), FLOW_CONNECT_CANCELLED);
      expect(await handle.getAttribute('aria-pressed')).toBe('false');
      expect(await handleOf(page, PLANNED, 'done', BUILT).count(), 'Escape connects nothing').toBe(1);
      // Again, and now the step: focus on it and Enter, as a keyboard reaches it.
      await handle.focus();
      await page.keyboard.press(' ');
      await says(status(page), flowConnectingWords('done', PLAN.title));
      await target.focus();
      await page.keyboard.press('Enter');
      await says(status(page), flowConnectedWords('done', PLAN.title, CHECKS.title));
      const { bottomX, bottomY } = portsOf(PLANNED);
      await expect.poll(() => arrowsFrom(page, bottomX, bottomY).then((ds) => ds.map(endOf))).toEqual([portsOf(CHECKED).top]);
      expect(await activeName(page), 'focus is back on the handle, now named for the new step')
        .toBe(flowHandleName('done', PLAN.title, CHECKS.title));
      expect(await rowOf(page, PLAN.title).getAttribute('aria-pressed')).toBe('true');
      expect(writes).toEqual([]);
      await shoot(page, `flows-connect-keys-${width}-${theme}`);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('a mouse drag that starts at the step\'s centre still moves the step: it starts no connection', async () => {
    const { ctx, page, errors } = await openEditor(width, theme);
    try {
      const step = stepOf(page, PLANNED);
      await step.scrollIntoViewIfNeeded();
      const [cx, cy] = centre((await step.boundingBox())!);
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx + 30, cy + 10, { steps: 4 });
      expect(await placeOf(step), 'the step is drawn moving').toBe(at(PLANNED.at.x + 30, PLANNED.at.y + 10));
      await hasCount(page.locator('.flow-link-line'), 0, 'no connection line');
      await page.mouse.move(cx + 61, cy + 27, { steps: 4 });
      await page.mouse.up();
      await expect.poll(() => placeOf(step)).toBe(at(PLANNED.at.x + 64, PLANNED.at.y + 24));
      await says(status(page), '', 'the status line says nothing of a connection');
      await hasCount(handleOf(page, PLANNED, 'done', BUILT), 1, 'its outcome still leads where it did');
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('where the handle\'s 12 px circle overlaps the step\'s bottom edge the press is the handle\'s; 6 px inside the edge, beside it, it is the step\'s', async () => {
    const { ctx, page, errors } = await openEditor(width, theme);
    try {
      const step = stepOf(page, PLANNED);
      await step.scrollIntoViewIfNeeded();
      const box = (await step.boundingBox())!;
      const hb = (await handleOf(page, PLANNED, 'done', BUILT).boundingBox())!;
      const [hx] = centre(hb);
      const bottom = box.y + box.height - 6;
      // Over the circle, inside the step: a connection starts (a line follows the pointer), and the step stays where it is.
      await page.mouse.move(hx, bottom);
      await page.mouse.down();
      await page.mouse.move(hx + 30, bottom - 10, { steps: 4 });
      await hasCount(page.locator('.flow-link-line'), 1, 'a press on the circle starts a connection');
      expect(await placeOf(step), 'and moves no step').toBe(at(PLANNED.at.x, PLANNED.at.y));
      await page.mouse.up();
      await says(status(page), FLOW_CONNECT_MISSED);
      // Beside the circle, the same 6 px inside the edge: the step moves.
      await page.mouse.move(box.x + 40, bottom);
      await page.mouse.down();
      await page.mouse.move(box.x + 70, bottom + 8, { steps: 4 });
      await hasCount(page.locator('.flow-link-line'), 0, 'no connection line beside the circle');
      expect(await placeOf(step)).toBe(at(PLANNED.at.x + 30, PLANNED.at.y + 8));
      await page.mouse.up();
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('with the flow pinned a programme\'s dot sits on its step and breathes; the end step\'s is still; reduced motion stills them all', async () => {
    const { ctx, page, errors } = await openEditor(width, theme, { pinned: true });
    try {
      await page.waitForSelector('circle.flow-live', { timeout: 20_000 });
      const planned = page.getByRole('button', { name: stepButtonName(PLANNED, { titles: ['Programme A', 'Programme B'], ended: false }), exact: true });
      const ended = page.getByRole('button', { name: stepButtonName(ENDED, { titles: ['Programme C'], ended: true }), exact: true });
      await planned.scrollIntoViewIfNeeded();
      const [dotOn, dotEnd] = [planned.locator('circle.flow-live'), ended.locator('circle.flow-live')];
      await hasCount(dotOn, 1, 'one dot on the step two programmes stand on');
      await hasCount(dotEnd, 1);
      await hasCount(page.locator('circle.flow-live'), 2, 'a dot on those two steps and no other');
      // The dot is inside its own step's box, at the top right.
      const [stepBox, dotBox] = [(await planned.boundingBox())!, (await dotOn.boundingBox())!];
      expect(dotBox.x).toBeGreaterThanOrEqual(stepBox.x);
      expect(dotBox.x + dotBox.width).toBeLessThanOrEqual(stepBox.x + stepBox.width);
      expect(dotBox.y).toBeGreaterThanOrEqual(stepBox.y);
      expect(dotBox.y + dotBox.height).toBeLessThanOrEqual(stepBox.y + stepBox.height);
      expect(dotBox.x - stepBox.x, 'at the right of the step').toBeGreaterThan(STEP_W / 2);
      expect(await planned.locator('text').filter({ hasText: /^2$/ }).count(), 'the count of two programmes beside the dot').toBe(1);
      // `anims`: the dot's running animations as the browser's animation engine has them (`getAnimations`), with the clock of
      // the first: that clock advances while it runs, which no two equal opacities can fake or hide (the opacity wave repeats).
      const css = (dot: Locator) => dot.evaluate((c) => {
        const s = getComputedStyle(c);
        const anims = c.getAnimations().map((a) => ({ name: (a as CSSAnimation).animationName, state: a.playState, time: Number(a.currentTime) }));
        return { name: s.animationName, state: s.animationPlayState, fill: s.fill, opacity: Number(s.opacity), anims };
      });
      const first = await css(dotOn);
      expect(first.name, 'the design system\'s own breathing').toBe('dot-breathe');
      expect(first.state).toBe('running');
      expect(first.anims.map((a) => [a.name, a.state]), 'one running animation on the dot').toEqual([['dot-breathe', 'running']]);
      await page.waitForTimeout(400);
      const mid = await css(dotOn);
      await page.waitForTimeout(500);
      const second = await css(dotOn);
      expect(mid.anims[0]!.time, 'the animation clock advances between reads').toBeGreaterThanOrEqual(first.anims[0]!.time + 300);
      expect(second.anims[0]!.time).toBeGreaterThanOrEqual(mid.anims[0]!.time + 400);
      const opacities = [first.opacity, mid.opacity, second.opacity];
      expect(new Set(opacities).size, `the dot breathes: its opacity moved over three reads, ${opacities.join(', ')}`).toBeGreaterThan(1);
      for (const o of opacities) { expect(o).toBeGreaterThanOrEqual(0.5); expect(o).toBeLessThanOrEqual(1); }
      const still = await css(dotEnd);
      expect(still.name, 'the end step\'s dot does not animate').toBe('none');
      expect(still.opacity).toBe(1);
      expect(still.fill, 'and is in the done hue, not the busy one').not.toBe(first.fill);
      await shoot(page, `flows-connect-live-${width}-${theme}`);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForTimeout(150);
      for (const dot of [dotOn, dotEnd]) {
        const a = await css(dot);
        await page.waitForTimeout(700);
        const b = await css(dot);
        expect(a.name, 'under reduced motion no dot animates').toBe('none');
        expect(a.anims, 'and the browser runs no animation on it').toEqual([]);
        expect(b.opacity, 'and it stays put').toBe(a.opacity);
        expect(a.opacity).toBe(1);
      }
      expect(await page.evaluate(sideways), 'sideways scroll').toBe(0);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('every kind swatch\'s fill is its kind\'s colour, and the four differ', async () => {
    const { ctx, page, errors } = await openEditor(width, theme);
    try {
      const fills: Record<string, string> = {};
      for (const kind of BLOCK_KINDS) {
        const b = DOC.blocks.find((x) => x.kind === kind)!;
        const step = stepOf(page, b);
        await step.scrollIntoViewIfNeeded();
        const read = await step.locator('rect[x="12"][y="12"]').evaluate((r, k) => {
          const probe = document.createElement('i');
          probe.style.color = `var(--kind-${k})`;
          document.body.append(probe);
          const token = getComputedStyle(probe).color;
          probe.remove();
          return { fill: getComputedStyle(r).fill, token, size: [r.getAttribute('width'), r.getAttribute('height')] };
        }, kind);
        expect(read.size, `${kind}: an 8 by 8 swatch`).toEqual(['8', '8']);
        expect(read.token, `${kind}: the token resolves to a colour`).toMatch(/^rgb/);
        expect(read.fill, `${kind}: the swatch is filled with its token`).toBe(read.token);
        fills[kind] = read.fill;
      }
      expect(new Set(Object.values(fills)).size, `the four kinds are four colours: ${JSON.stringify(fills)}`).toBe(BLOCK_KINDS.length);
      await shoot(page, `flows-connect-swatches-${width}-${theme}`);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);
});

describe.each([{ theme: 'light' }, { theme: PHOSPHOR }])('connecting by touch at 390 px, $theme', ({ theme }) => {
  const width = 390;

  it('a touch drag from a handle connects it, each touchmove is held, and neither the page nor the diagram scrolls', async () => {
    const { ctx, page, errors, writes } = await openEditor(width, theme);
    try {
      const handle = handleOf(page, PLANNED, 'done', BUILT);
      const target = stepOf(page, CHECKED);
      await bring(page, handle, target);
      const [hx, hy] = centre((await handle.boundingBox())!).map(Math.round) as [number, number];
      const [tx, ty] = centre((await target.boundingBox())!).map(Math.round) as [number, number];
      const scrolls = () => page.evaluate(() => ({
        page: window.scrollY,
        diagram: document.querySelector('svg[aria-label="The flow\'s diagram"]')!.parentElement!.scrollLeft,
      }));
      const before = await scrolls();
      // The page may scroll in the app's own pane, which `window.scrollY` never sees: the steps' places on the screen read it.
      const onScreen = async () => ({ source: await stepOf(page, PLANNED).boundingBox(), target: await target.boundingBox() });
      const boxesBefore = await onScreen();
      expect(boxesBefore.source).not.toBeNull();
      expect(boxesBefore.target).not.toBeNull();
      // Chrome ignores `touch-action` on an svg's inner elements: the diagram holds each one-finger touchmove of a touch that
      // started on a step or a handle (D-9216), or the browser takes the drag as a pan and sends pointercancel.
      await handle.evaluate((g) => {
        const w = window as unknown as { __cancels: number; __held: string[] };
        w.__cancels = 0;
        w.__held = [];
        g.addEventListener('pointercancel', () => { w.__cancels += 1; });
        window.addEventListener('touchmove', (e) => { w.__held.push(`${(e as TouchEvent).touches.length}:${e.defaultPrevented ? 'held' : 'free'}`); });
      });
      const cdp = await ctx.newCDPSession(page);
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
      const steps = 8;
      await touch('touchStart', hx, hy);
      for (let i = 1; i <= steps; i++) await touch('touchMove', Math.round(hx + ((tx - hx) * i) / steps), Math.round(hy + ((ty - hy) * i) / steps));
      await touch('touchEnd', tx, ty);
      await hasCount(handleOf(page, PLANNED, 'done', CHECKED), 1, 'the handle names the new step');
      const { bottomX, bottomY } = portsOf(PLANNED);
      await expect.poll(() => arrowsFrom(page, bottomX, bottomY).then((ds) => ds.map(endOf))).toEqual([portsOf(CHECKED).top]);
      await says(status(page), flowConnectedWords('done', PLAN.title, CHECKS.title));
      const out = await page.evaluate(() => {
        const w = window as unknown as { __cancels: number; __held: string[] };
        return { __cancels: w.__cancels, __held: w.__held };
      });
      expect(out.__cancels, 'the browser took no pan').toBe(0);
      expect(out.__held.length, 'the drag sent touchmoves').toBeGreaterThan(0);
      expect(out.__held.every((h) => h === '1:held'), `every one-finger touchmove was held: ${out.__held.join(' ')}`).toBe(true);
      expect(await scrolls(), 'the touch drew a connection, it did not move the page or the diagram').toEqual(before);
      // The connecting step is selected, so its 2 px edge widens its box by a pixel (measured: 65x177 becomes 66x178, half a pixel
      // each way); a pane that scrolled would move both boxes by far more, and the target's must not change at all.
      const boxesAfter = await onScreen();
      expect(boxesAfter.target, 'nor the app\'s own pane: the target step is where it was on the screen').toEqual(boxesBefore.target);
      for (const k of ['x', 'y', 'width', 'height'] as const) {
        expect(Math.abs(boxesAfter.source![k] - boxesBefore.source![k]), `the source step's ${k} on the screen (only its selected edge)`).toBeLessThanOrEqual(1);
      }
      expect(await placeOf(stepOf(page, PLANNED)), 'a connection moves no step').toBe(at(PLANNED.at.x, PLANNED.at.y));
      expect(await rowOf(page, PLAN.title).getAttribute('aria-pressed'), 'the connecting step is selected').toBe('true');
      expect(writes).toEqual([]);
      expect(await page.evaluate(sideways), 'sideways scroll').toBe(0);
      await shoot(page, `flows-connect-touch-${width}-${theme}`);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('a tap on a handle waits for a step, and a tap on the step then connects it', async () => {
    const { ctx, page, errors } = await openEditor(width, theme);
    try {
      const handle = handleOf(page, PLANNED, 'done', BUILT);
      const target = stepOf(page, CHECKED);
      await bring(page, handle, target);
      const [hx, hy] = centre((await handle.boundingBox())!);
      await page.touchscreen.tap(hx, hy);
      await says(status(page), flowConnectingWords('done', PLAN.title));
      const [tx, ty] = centre((await target.boundingBox())!);
      await page.touchscreen.tap(tx, ty);
      await says(status(page), flowConnectedWords('done', PLAN.title, CHECKS.title));
      const { bottomX, bottomY } = portsOf(PLANNED);
      await expect.poll(() => arrowsFrom(page, bottomX, bottomY).then((ds) => ds.map(endOf))).toEqual([portsOf(CHECKED).top]);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);
});
