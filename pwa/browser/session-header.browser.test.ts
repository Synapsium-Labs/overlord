// The session header names the session, shows every chip whole, and its doors carry words (desktop polish T3c,
// D-6333), in a real Chrome over the production build.
//
// What jsdom cannot hold: at 360, 390, 899, 900, 1280 and 1920 in both skins and both palettes, a workspace session
// with EVERY chip (a long branch, a long model id, a coordinator) and a main checkout show no chip text ellipsized and
// no chip text running out of its pill (wrapped, in the overview card since wave D); from 900 the header's three doors show their words beside the glyph, below 900 they stay glyphs at 44 px;
// and Instrument's interim header (the shared `SessionHeader`) at 1280 and at 900 is no taller than its one line measures
// (65.5 and 84 px since the overview card's wave D; 108.25 and 201 before it). Since wave D the header
// is one line (the title, the status and the row's fault, the doors) and the chips are the overview card's, which the
// ellipsis case opens and reads with the header.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/session-header.browser.test.ts )`.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@ccrc/ui';
import { resolveChrome } from './harness';
import { fleetFrame, openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer, type OpenedApp } from './app';
import { fleetSession } from '../test/fleetFixture';

const THEMES = [PHOSPHOR, 'light'];
const SKINS = [REFINED, INSTRUMENT];
const views = (widths: number[]): AppView[] => SKINS.flatMap((skin) => THEMES.flatMap((theme) =>
  widths.map((width) => ({ skin, theme, width }))));
const named = (v: AppView): string => `${v.skin}, ${v.theme}, ${v.width}px`;

/** Instrument's interim header (the shared `SessionHeader`) at 1280, fixture below, with `WS_DESK`: the `.chat-head` border
 *  box's height in CSS px. It was the BASE's (47b5704e2, 2026-10-27, before any T3c source edit): 108.25 px in both palettes.
 *  RE-PINNED BY WAVE D, as 900 was (review 4558 F4): the header is one line, the status on the title's line, measured
 *  65 px in both palettes on this box's Chromium, held at 65.5; the base's figure would let a chip row come back unseen.
 *  Never raise it: a taller header is fixed in the stylesheet. */
const HEAD_1280_PX = 65.5;
/** The same header at exactly 900, where the detail pane is narrowest and the worded doors squeeze the chip column:
 *  measured 187.63 px in both palettes at 2ca0659b5 (139.63 on the base). The coordinator accepted that growth; this
 *  bound stops it creeping (review 1078 F2). Never raise it: a taller header is fixed in the stylesheet.
 *  RAISED ONCE, BY RULING (the coordinator's ruling A, session overview card wave B, 2026-11-30): the Overview button is
 *  the header's new door and the only door to the floating card at that width; glyph-only below 1280, it brought the header
 *  to 200.8 px in both palettes, and 201 held until wave D.
 *  RE-PINNED BY WAVE D (the header is one line; its chips, details and coordination line are the overview card's): measured
 *  83.31 px in both palettes on this box's Chromium (the title, with the long `with coordinator · …` status wrapping under
 *  it in the narrowest pane, beside the doors), and 65 px at 1280, where the status sits on the title's line. */
const HEAD_900_PX = 84;

// ---- the fixture: neutral names -----------------------------------------------------------------------------------
const NOW = 1_792_362_479;
const LONG_BRANCH = 'ws/quiet-basin-a-long-branch-name-that-no-rail-holds-in-one-piece';
const LONG_MODEL = 'claude-opus-5-5-with-a-very-long-model-identifier-20261027';
const WS = fleetSession({
  id: 'project-a-quiet-basin', wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a/quiet-basin',
  workspace: 'quiet-basin', name: 'quiet-basin', status: 'busy', bucket: 'working', model: LONG_MODEL, effort: 'high',
  branch: LONG_BRANCH, ctxPct: 40,
  withCoordinator: { kind: 'question', parentId: 'project-a-coordinator-with-a-long-name-id', since: NOW, notifyAt: NOW + 600_000 },
  pr: {
    phase: 'open', number: 123, url: null, title: null, checks: 'pass', checkNames: null, ahead: 1, reason: null,
    checkedAt: null, mergedAt: null, retryAt: null,
  },
});
/** The height case's session: every chip too, with a branch past the old 22-character cap but one a desk's row can hold
 *  (the stress session above wraps its row by design, so it cannot pin a height). */
const WS_DESK = fleetSession({
  ...WS, id: 'project-a-header-height', workspace: 'header-height', name: 'header-height',
  model: 'claude-opus-5-5-20261027', branch: 'ws/header-names-the-session',
});
const MAIN = fleetSession({
  id: 'lane-a-project-a', wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a',
  workspace: null, name: null, status: 'idle', bucket: 'idle', model: LONG_MODEL, effort: 'high', branch: LONG_BRANCH,
});
const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': { accounts: [], projected: null, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false }] },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a' }] },
    '/api/runs': [], '/api/claims': [],
  },
  fleetFrames: [{ type: 'fleet', sessions: [WS, MAIN, WS_DESK] }],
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

/** 130 characters of the status-wrap case's words: a name no phone's title row holds. */
const LONG_NAME = 'garden stone silver harbor morning cedars quiet river nimble copper lantern meadow willow granite amber falcon '
  .repeat(2).slice(0, 130).trimEnd();

/** Give `WS_DESK` the 130-character name through the fleet frame (never by editing the title's text node: the span and the
 *  button are two elements, so an edited node is lost to a swap), and wait for the title to be the button that draws the name
 *  whole (the rename types into the span; the swap to the button remounts the label, which draws it at once). */
async function lengthenTitle({ page, send }: OpenedApp): Promise<void> {
  send('/ws/fleet', fleetFrame([WS, MAIN, { ...WS_DESK, name: LONG_NAME }]));
  await page.waitForFunction(
    (n) => (document.querySelector('.chat-head button.chat-title-text')?.textContent ?? '').trim() === n, LONG_NAME, { timeout: 10_000 });
}

async function openSession(view: AppView, id: string, fixture: AppFixture = FIXTURE) {
  const opened = await openApp(browser!, view, fixture);
  await opened.page.goto(`${server!.origin}/s/${id}`);
  // The status (from the fleet frame) and the doors: since wave D the header's one line, and the chips are the card's.
  await opened.page.waitForSelector('.chat-head .status-line', { timeout: 20_000 });
  await opened.page.waitForSelector('.chat-head .keycap--term', { timeout: 20_000 });
  await opened.page.waitForTimeout(500); // the first paint's transitions and the fleet frame settle
  return opened;
}

/** Open the overview card where it is closed (the float's header button at a narrower desk, the foot handle on a phone; a
 *  column is open on arrival), and wait for its Session section's chips. */
async function openCard(page: Page): Promise<void> {
  const open = await page.evaluate(() => document.querySelector('#overview[data-open="true"]') !== null);
  if (!open) await page.click(".chat-head [data-command='toggle-overview'], .chat .overview-handle");
  await page.waitForFunction(() => document.querySelectorAll('#overview [data-section="session"] .metachip-text').length >= 2,
    undefined, { timeout: 20_000 });
  await page.waitForTimeout(400); // the sheet's rise settles
}

// Since wave D the header keeps the title, the crumb and the status, and the chips are the overview card's Session section's:
// the case opens the card and reads the header and the card together, so no chip leaves the rule by moving. Since desktop
// polish wave 229 the session's title is one line, cut with an ellipsis, by design: its box (`.chat-title-text`) is the one
// text the header cuts, and the case checks it is the only one (review fix round 1, F8).
describe('no chip text is ellipsized, in the header or in the overview card; the session title alone is cut', () => {
  for (const view of views([360, 390, 899, 900, 1280, 1920])) {
    for (const session of [WS, MAIN]) {
      it(`${named(view)}, ${session.workspace === null ? 'a main checkout' : 'a workspace'}`, async () => {
        const { ctx, page, errors } = await openSession(view, session.id);
        try {
          await openCard(page);
          const faults = await page.evaluate(() => {
            const out: string[] = [];
            const texts = document.querySelectorAll<HTMLElement>(
              '.chat-head .status-line, .chat-head .status-line-lead, .chat-head .status-line-name, '
              + '.chat-head .chat-crumb, #overview .metachip-text, #overview [data-section="session"] .chip',
            );
            // The header's ellipsis boxes are the title's, and in Instrument the crumb's too (review 4838 G6, D-9876): its crumb
            // is inside the heading and gives way below the title's floor, so a long project name is cut with an ellipsis there.
            // Refined's crumb is outside the heading and is never cut. The per-text loop below keeps `.chat-crumb` uncut for
            // this fixture's short names (C6), and the heading itself never overflows (G10).
            const cuts = [...document.querySelectorAll<HTMLElement>('.chat-head *')]
              .filter((e) => getComputedStyle(e).textOverflow === 'ellipsis' && getComputedStyle(e).overflowX !== 'visible')
              .map((e) => e.className.toString().split(' ')[0]);
            const inHeading = document.querySelector('.chat-head .chat-title > .chat-crumb') !== null;
            const allowed = inHeading ? 'chat-crumb chat-title-text' : 'chat-title-text';
            if (cuts.join(' ') !== allowed) out.push(`the header's ellipses are [${cuts.join(', ')}], not [${allowed}]`);
            const heading = document.querySelector<HTMLElement>('.chat-head .chat-title');
            if (heading !== null && heading.scrollWidth > heading.clientWidth + 1) {
              out.push(`the heading overflows: scrollWidth ${heading.scrollWidth} > clientWidth ${heading.clientWidth}`);
            }
            for (const el of texts) {
              const name = `${el.className.toString().split(' ')[0]} "${(el.textContent ?? '').slice(0, 24)}"`;
              const cs = getComputedStyle(el);
              if (el.scrollWidth > el.clientWidth + 1) out.push(`${name}: scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}`);
              // The crumb may carry the ellipsis rule (above); its own scroll check keeps it uncut for these names (C6).
              if (cs.textOverflow === 'ellipsis' && cs.overflowX !== 'visible' && !el.matches('.chat-crumb')) out.push(`${name}: ellipsis with clipping`);
              // The text stays inside the pill (or the status strip) that holds it.
              const box = el.matches('.metachip-text') ? el.closest<HTMLElement>('.metachip')
                : el.matches('.status-line-name, .status-line-lead') ? el.closest<HTMLElement>('.status-line') : null;
              if (box !== null) {
                const r = el.getBoundingClientRect();
                const b = box.getBoundingClientRect();
                if (r.right > b.right + 1 || r.left < b.left - 1) out.push(`${name}: runs out of its box (${Math.round(r.right)} > ${Math.round(b.right)})`);
              }
            }
            if (texts.length < 4) out.push(`only ${texts.length} chip texts were found`);
            // A wrapped header, or an open card, never scrolls the page sideways.
            if (document.documentElement.scrollWidth > window.innerWidth + 0.5) out.push('the page scrolls sideways');
            return out;
          });
          expect(faults).toEqual([]);
          expect(errors).toEqual([]);
        } finally {
          await ctx.close();
        }
      });
    }
  }
});

describe('the doors carry words at the desk and stay glyphs on a phone', () => {
  for (const view of views([900, 1280, 1920])) {
    it(`Terminal shows its word, and there is no More door and no PR door (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view, WS.id);
      try {
        const m = await page.evaluate(() => {
          const word = (sel: string): { text: string; width: number } => {
            const w = document.querySelector<HTMLElement>(`.chat-head ${sel} .keycap-word`);
            return { text: w?.innerText ?? '', width: Math.round(w?.getBoundingClientRect().width ?? 0) };
          };
          return {
            term: word('.keycap--term'), label: document.querySelector('.chat-head .keycap--term')?.getAttribute('aria-label'),
            more: document.querySelectorAll('.chat-head .keycap--more, .chat-head [aria-label="More"]').length,
            pr: document.querySelectorAll('.chat-head .keycap--pr').length,
          };
        });
        expect(m.term.text, 'Terminal').toBe('Terminal');
        expect(m.term.width).toBeGreaterThan(0);
        // The header's ⋯ menu is gone at every width (desktop polish wave 232): each of its acts has a home on the page.
        expect(m.more, 'no More door in the header').toBe(0);
        // The header's PR door is gone (desktop polish wave 229); the command palette opens the PR sheet (wave 232).
        expect(m.pr, 'no PR door in the header').toBe(0);
        // The accessible name stays what it was.
        expect(m.label).toBe('Terminal');
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  for (const view of views([360, 390, 899])) {
    it(`below 900 the doors are glyphs, each at least 44 px, each keeping its accessible name (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view, WS.id);
      try {
        const m = await page.evaluate(() => {
          const caps = [...document.querySelectorAll<HTMLElement>('.chat-head .keycap')].filter((c) => c.getClientRects().length > 0);
          return {
            shown: [...document.querySelectorAll<HTMLElement>('.chat-head .keycap-word')].filter((w) => w.getClientRects().length > 0).length,
            sizes: caps.map((c) => [Math.round(c.getBoundingClientRect().width), Math.round(c.getBoundingClientRect().height)]),
            // The Terminal door's hover words, as the More door's were checked beside it before wave 232.
            titles: caps.filter((c) => c.classList.contains('keycap--term')).map((c) => c.getAttribute('title')),
            names: caps.map((c) => c.getAttribute('aria-label')),
          };
        });
        expect(m.shown, 'no door word is drawn').toBe(0);
        // The ⋯ door is gone (desktop polish wave 232): every glyph door left keeps its accessible name, Terminal among them.
        expect(m.names, 'Terminal is drawn').toContain('Terminal');
        expect(m.names, 'no More door').not.toContain('More');
        for (const n of m.names) expect(n, 'each glyph door is named').toBeTruthy();
        for (const [w, h] of m.sizes) {
          expect(w).toBeGreaterThanOrEqual(44);
          expect(h).toBeGreaterThanOrEqual(44);
        }
        for (const t of m.titles) expect(t).toBeTruthy();
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

// CARRY G4 (desktop polish wave 231, the header wave's review): the title's button is one line of `--fs-base` at
// `--lh-tight`, about 18.75 px tall. On a coarse pointer its hit area grows, not the drawn header: equal padding and negative
// margin on the button alone (review fix round 2 moved them off the heading, which clips only sideways there), up by the 4 px
// row gap to the doors row (Instrument below 900 px; Refined has more room above) and down into the header's bottom padding.
// Measured at 390 in both skins and palettes against the same page with the button's two declarations taken away: the closed
// header is no taller, the title's box is about 16 px taller and a tap just under its drawn line lands on it, where no status
// wrapped under the title covers that point (wave 232: the status takes its own taps, the case after this one), and every
// door above still takes its own tap. RED FIRST: without the rule the box is the drawn line's height.
describe("the title's hit area on a phone grows, not the header (carry G4)", () => {
  for (const view of views([390])) {
    it(`taller than the drawn title, the closed header no taller, the doors still reachable (${named(view)})`, async () => {
      const opened = await openSession(view, WS_DESK.id);
      const { ctx, page, errors } = opened;
      try {
        // The grown hit area is the button's alone (review 4838 G2): `WS_DESK`'s name is whole at 390, so its title is a plain
        // span, which takes none. A name no phone holds makes it cut, and so the button, through the fleet frame.
        await lengthenTitle(opened);
        expect(await page.locator('.chat-head .chat-title-text').evaluate((el) => el.tagName), 'a cut title is the button').toBe('BUTTON');
        const m = await page.evaluate(() => {
          const head = document.querySelector<HTMLElement>('.chat-head')!;
          const title = head.querySelector<HTMLElement>('.chat-title-text')!;
          const doors = [...head.querySelectorAll<HTMLElement>('.chat-back, .keycap--term, [data-command="toggle-overview"]')]
            .filter((d) => d.getClientRects().length > 0);
          const reach = doors.map((d) => {
            const r = d.getBoundingClientRect();
            const hit = (y: number): boolean => { const e = document.elementFromPoint(r.left + r.width / 2, y); return e !== null && d.contains(e); };
            return { door: d.className, mid: hit(r.top + r.height / 2), bottom: hit(r.bottom - 1) };
          });
          const tr = title.getBoundingClientRect();
          // Just under the drawn line (the heading's own box, which clips only sideways), at a point no status covers: a status
          // wrapped under the title takes its own taps (review 4935 F1, the case below), so the title's reach is measured in
          // the row gap above it, or beside it.
          const y = head.querySelector<HTMLElement>('.chat-title')!.getBoundingClientRect().bottom + 2;
          const sr = head.querySelector<HTMLElement>('.chat-status')?.getBoundingClientRect() ?? null;
          const covered = (x: number): boolean => sr !== null && x >= sr.left - 1 && x <= sr.right + 1 && y >= sr.top - 1 && y <= sr.bottom + 1;
          const xs = [tr.left + 4, tr.left + tr.width / 2, tr.right - 4].filter((x) => !covered(x));
          const under = xs.length === 0 ? null : document.elementFromPoint(xs[0]!, y);
          const now = { head: head.getBoundingClientRect().height, hit: tr.height };
          const off = document.createElement('style');
          off.textContent = '.chat-title > .chat-title-text { padding-block: 0 !important; margin-block: 0 !important; }';
          document.head.append(off);
          const drawn = { head: head.getBoundingClientRect().height, hit: title.getBoundingClientRect().height };
          off.remove();
          return {
            coarse: matchMedia('(pointer: coarse)').matches, now, drawn, reach, uncovered: xs.length,
            underTitle: under !== null && title.contains(under),
          };
        });
        expect(m.uncovered, 'CONTROL: some point just under the drawn line is no status\'s').toBeGreaterThan(0);
        expect(m.coarse, 'a phone has a coarse pointer').toBe(true);
        expect(m.drawn.hit, 'the drawn title is one short line').toBeLessThan(20);
        expect(Math.abs(m.now.head - m.drawn.head), 'the closed header is no taller').toBeLessThan(0.5);
        expect(m.now.hit, 'the hit box is taller by the gap above and the padding below').toBeGreaterThanOrEqual(m.drawn.hit + 15.5);
        expect(m.underTitle, 'a tap just under the drawn line lands on the title').toBe(true);
        expect(m.reach.length, 'the doors row is measured').toBeGreaterThan(0);
        for (const r of m.reach) expect([r.door, r.mid, r.bottom]).toEqual([r.door, true, true]);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    // The reach and the pointer cursor belong to the button (review 4838 G2, C11): an uncut title is a span, a control no
    // longer, so on a phone it takes no hit area (no padding, no negative margin) and shows no pointer.
    it(`the uncut title takes no reach and no pointer cursor on a phone (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view, WS_DESK.id);
      try {
        const m = await page.evaluate(() => {
          const title = document.querySelector<HTMLElement>('.chat-head .chat-title-text')!;
          const cs = getComputedStyle(title);
          return {
            coarse: matchMedia('(pointer: coarse)').matches, tag: title.tagName, padding: cs.paddingBlockStart,
            margin: cs.marginBlockStart, cursor: cs.cursor,
          };
        });
        expect(m.coarse, 'CONTROL: a phone has a coarse pointer').toBe(true);
        expect(m.tag, 'the fixture draws WS_DESK\'s title uncut: a span').toBe('SPAN');
        expect(m.padding, 'no reach above').toBe('0px');
        expect(m.margin, 'no negative margin').toBe('0px');
        expect(m.cursor, 'no pointer cursor on text that does nothing').not.toBe('pointer');
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

// CARRY F1 AND F2 OF REVIEW 4935 (desktop polish wave 232): where the title's row is too narrow for the title and the status,
// the status wraps under the title (`.chat-title-wrap`), inside the reach of the title's grown hit area (the case above). The
// status is not a control, but it is what is drawn there, so it takes its own taps: on a coarse pointer it paints above the
// title's button (chat.css). Measured on a phone in both skins and palettes: the session is given a name of 130 characters
// through the fleet frame, so the title is cut (the button) and the status sits on a row of its own, then every row of the status's top 8 px (the button's reach below the
// drawn line is 12 px, the row gap 4) is hit-tested where the status and the title button overlap. RED FIRST: without
// the rule, some of those taps land on the title button in both skins, at both widths and in both palettes.
describe('a status wrapped under the title takes its own taps on a phone (review 4935 F1, F2)', () => {
  for (const view of views([360, 390])) {
    it(`the status's top rows reach the status, not the title (${named(view)})`, async () => {
      const opened = await openSession(view, WS_DESK.id);
      const { ctx, page, errors } = opened;
      try {
        // The title is cut by a name no phone's row holds, made through the fleet frame (the in-place length loop is gone: the
        // span and the button are two elements, so a node edited in place is lost to the swap), and it is the button the
        // status's wrap is measured against (G4's reach is the button's).
        await lengthenTitle(opened);
        expect(await page.locator('.chat-head .chat-title-text').evaluate((el) => el.tagName), 'a cut title is the button').toBe('BUTTON');
        const m = await page.evaluate((len) => {
          const head = document.querySelector<HTMLElement>('.chat-head')!;
          const title = head.querySelector<HTMLElement>('.chat-title')!;
          const nameEl = title.querySelector<HTMLElement>('.chat-title-text')!;
          const status = head.querySelector<HTMLElement>('.chat-status');
          if (status === null) return { wrapped: false, len: -1, overlap: false, misses: [] as string[], probed: 0 };
          const below = (): boolean => status.getBoundingClientRect().top >= title.getBoundingClientRect().bottom - 0.5;
          if (!below()) return { wrapped: false, len, overlap: false, misses: [] as string[], probed: 0 };
          const sr = status.getBoundingClientRect();
          const tr = nameEl.getBoundingClientRect();
          // Instrument's crumb can sit to the left of the title button. Probe where both boxes actually reach.
          const left = Math.max(sr.left, tr.left);
          const right = Math.min(sr.right, tr.right);
          const overlap = right > left + 1 && tr.bottom > sr.top + 1;
          const x = left + Math.min(4, (right - left) / 2);
          const misses: string[] = [];
          let probed = 0;
          for (let dy = 0.5; dy < Math.min(8, sr.height); dy += 1) {
            const at = document.elementFromPoint(x, sr.top + dy);
            probed += 1;
            if (at === null || !status.contains(at)) misses.push(`${dy}px: ${at === null ? 'nothing' : `${at.tagName}.${at.className}`}`);
          }
          return { wrapped: true, len, overlap, misses, probed };
        }, LONG_NAME.length);
        expect(m.wrapped, `the status wraps under a name of ${m.len} characters`).toBe(true);
        expect(m.overlap, 'CONTROL: the sampled status overlaps the title button').toBe(true);
        expect(m.probed, 'the status\'s top rows are probed').toBeGreaterThanOrEqual(7);
        expect(m.misses, 'every probed row of the status is the status\'s').toEqual([]);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

// A LONG PROJECT NAME LEAVES THE TITLE ITS FLOOR (review 4838 G6's F4 half and G10, desktop polish wave 264, D-9876).
// Instrument's crumb sits inside the heading with the title; it was drawn whole at every width (wave 229), so a long project
// name took the whole row and left the title 0 px. The crumb is capped against the title's row (`.chat-title-wrap`, a size
// container): the row's width less 5rem, so the title keeps its floor, `floorOf()` (5rem less the separator and the heading's
// two gaps), and the crumb gives way below it with an ellipsis. Refined's crumb is outside the heading and is untouched.
/** The longest project name, in letters, whose crumb is whole at 390 (and at 900) beside `ws-c-a-branch-title` in Instrument
 *  (phosphor), measured by `!textCut` (both checks) at the trigger and one past it, on this build, 2026-12-17: 43 at 390
 *  (text 283.81 px in a 283.81 px box; 44 reads 290.41 in 290) and 44 at 900 (290.41 in 290.41; 45 reads 297 in 292.19), the
 *  plan's own figures. */
const TRIGGER_390 = 43;
const TRIGGER_900 = 44;
const LONG_PROJECT = 'project-a-with-a-very-long-project-name-that-fills-the-line';
const LETTERS = `${LONG_PROJECT}-${LONG_PROJECT}-${LONG_PROJECT}`;
const crumbSession = (project: string, workspace: string, name: string) => fleetSession({
  ...WS, id: `${project}-${workspace}`, project, workdir: `/w/${project}/${workspace}`, workspace, name, branch: `ws/${name}`,
  withCoordinator: null, pr: null,
});
const LONG_CRUMB = crumbSession(LONG_PROJECT, 'ws-c', 'ws-c-a-branch-title');
const LONG_CRUMB_SHORT = crumbSession(LONG_PROJECT, 'ws-e', 'ws-e');
const UNDER = crumbSession(LETTERS.slice(0, TRIGGER_390 - 2), 'ws-c', 'ws-c-a-branch-title');
const OVER = crumbSession(LETTERS.slice(0, TRIGGER_390 + 3), 'ws-c', 'ws-c-a-branch-title');
const OVER_SHORT = crumbSession(LETTERS.slice(0, TRIGGER_390 + 3), 'ws-e', 'ws-e');
const FITS_SHORT = crumbSession(LETTERS.slice(0, TRIGGER_900 - 2), 'ws-e', 'ws-e');
// A project name with no break opportunity (underscores, no hyphen), longer than the crumb's cap at 390.
const UNBREAKABLE = crumbSession('project_alpha_beta_gamma_delta_epsilon_zeta_eta_theta_iota', 'ws-e', 'ws-e');
const CRUMB_SESSIONS = [LONG_CRUMB, LONG_CRUMB_SHORT, UNDER, OVER, OVER_SHORT, UNBREAKABLE, FITS_SHORT];
const CRUMB_FIXTURE: AppFixture = {
  api: {
    ...FIXTURE.api,
    '/api/projects': {
      roots: ['/w'],
      projects: [LONG_PROJECT, ...CRUMB_SESSIONS.map((s) => s.project)].filter((p, i, a) => a.indexOf(p) === i)
        .map((name) => ({ name, workdir: `/w/${name}` })),
    },
  },
  fleetFrames: [{ type: 'fleet', sessions: CRUMB_SESSIONS }],
};

/** The reads, defined once in the page (`window.__crumb`): `cut` is `textCut`'s two checks (the integer one and the Range
 *  one within 0.01 px; it mirrors `pwa/src/lib/textCut.ts#textCut`, so change the tolerance in both), `floorOf` the
 *  title's derived floor and `capOf` the row less 5rem. */
async function installReads(page: Page): Promise<void> {
  await page.evaluate(() => {
    const q = (s: string): HTMLElement => document.querySelector<HTMLElement>(s)!;
    const cut = (el: HTMLElement): boolean => {
      if (el.scrollWidth > el.clientWidth) return true;
      const r = document.createRange();
      r.selectNodeContents(el);
      return r.getBoundingClientRect().width > el.getBoundingClientRect().width + 0.01;
    };
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const floorOf = (): number => {
      const crumb = q('.chat-head .chat-title > .chat-crumb').getBoundingClientRect();
      const sep = q('.chat-head .chat-crumb-sep').getBoundingClientRect();
      const title = q('.chat-head .chat-title-text').getBoundingClientRect();
      return 5 * rem - sep.width - (sep.left - crumb.right) - (title.left - sep.right);
    };
    const capOf = (): number => q('.chat-head .chat-title-wrap').getBoundingClientRect().width - 5 * rem;
    (window as unknown as { __crumb: object }).__crumb = { cut, floorOf, capOf };
  });
}
type Reads = { cut: (el: HTMLElement) => boolean; floorOf: () => number; capOf: () => number };

describe("a long project name leaves the session title its floor (review 4838 G6, G10)", () => {
  for (const view of views([320, 390, 900, 1280])) {
    const instrument = view.skin === INSTRUMENT;
    it(`a long project name leaves the title its floor, and nothing overflows the heading (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view, LONG_CRUMB.id, CRUMB_FIXTURE);
      try {
        await installReads(page);
        const m = await page.evaluate(() => {
          const { cut, floorOf, capOf } = (window as unknown as { __crumb: Reads }).__crumb;
          const q = (s: string): HTMLElement => document.querySelector<HTMLElement>(s)!;
          const heading = q('.chat-head .chat-title');
          const title = q('.chat-head .chat-title-text');
          const crumb = q('.chat-head .chat-crumb');
          const inside = crumb.parentElement === heading;
          return {
            inside, floor: inside ? floorOf() : 60, cap: inside ? capOf() : 0, title: title.getBoundingClientRect().width,
            headScroll: heading.scrollWidth, headClient: heading.clientWidth, titleCut: cut(title), tag: title.tagName,
            crumbCut: cut(crumb), crumbScroll: crumb.scrollWidth, crumbClient: crumb.clientWidth,
            crumbBox: crumb.getBoundingClientRect().width, crumbOverflow: getComputedStyle(crumb).textOverflow,
            crumbText: crumb.textContent,
          };
        });
        expect(m.inside, 'Instrument draws the crumb in the heading, Refined outside it').toBe(instrument);
        expect(m.title, 'the title keeps its floor').toBeGreaterThanOrEqual(m.floor - 0.5);
        expect(m.headScroll, 'nothing overflows the heading').toBeLessThanOrEqual(m.headClient + 1);
        if (m.titleCut) {
          // The title is cut, so it is the button: one Tab from the element before it lands on it, drawn at its floor.
          await page.evaluate(() => {
            const sel = 'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])';
            const all = [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.getClientRects().length > 0);
            const t = document.querySelector<HTMLElement>('.chat-head .chat-title-text')!;
            const before = all.filter((e) => e !== t && (e.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
            const prev = before[before.length - 1];
            if (prev !== undefined) prev.focus(); else (document.activeElement as HTMLElement | null)?.blur();
          });
          await page.keyboard.press('Tab');
          const f = await page.evaluate(() => {
            const a = document.activeElement as HTMLElement | null;
            return { tag: a?.tagName, cls: a?.className, visible: a?.matches(':focus-visible') === true, width: a?.getBoundingClientRect().width ?? 0 };
          });
          expect(f.tag, 'a cut title takes the focus as the button').toBe('BUTTON');
          expect(String(f.cls)).toContain('chat-title-text');
          expect(f.visible, 'matching :focus-visible').toBe(true);
          expect(f.width, 'at least its floor wide').toBeGreaterThanOrEqual(m.floor - 0.5);
          expect(m.tag).toBe('BUTTON');
        } else if (m.inside && m.crumbCut) {
          // Final review I-1: the title is whole but the heading's crumb is cut, so the title is the toggle that opens it.
          expect(m.tag, 'a whole title beside a cut crumb is the toggle').toBe('BUTTON');
        } else {
          expect(m.tag, 'nothing in the heading is cut: a plain span').toBe('SPAN');
        }
        if (instrument && view.width !== 1280) {
          expect(m.crumbCut, 'the crumb is cut at 320, 390 and 900').toBe(true);
          expect(m.crumbScroll).toBeGreaterThan(m.crumbClient);
          expect(m.crumbOverflow).toBe('ellipsis');
          expect(Math.abs(m.crumbBox - m.cap), `the crumb's box is the row less 5rem (${m.crumbBox} vs ${m.cap})`).toBeLessThanOrEqual(1);
        } else {
          expect(m.crumbCut, 'the crumb is whole in Refined and at 1280').toBe(false);
        }
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  for (const view of views([900, 1280])) {
    const instrument = view.skin === INSTRUMENT;
    it(`a long project name beside a short title is cut at 900 and whole at 1280 (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view, LONG_CRUMB_SHORT.id, CRUMB_FIXTURE);
      try {
        await installReads(page);
        const m = await page.evaluate(() => {
          const { cut, capOf } = (window as unknown as { __crumb: Reads }).__crumb;
          const crumb = document.querySelector<HTMLElement>('.chat-head .chat-crumb')!;
          const title = document.querySelector<HTMLElement>('.chat-head .chat-title-text')!;
          return {
            crumbCut: cut(crumb), crumbBox: crumb.getBoundingClientRect().width, cap: capOf(), titleCut: cut(title),
            titleText: title.textContent, crumbText: crumb.textContent, tag: title.tagName,
            expanded: title.getAttribute('aria-expanded'),
          };
        });
        expect(m.titleText).toBe('ws-e');
        expect(m.titleCut, 'the title floor wins at 900: ws-e is whole').toBe(false);
        expect(m.crumbText, 'the crumb is the project').toBe(LONG_PROJECT);
        if (instrument && view.width === 900) {
          expect(m.crumbCut, 'cut at 900').toBe(true);
          expect(Math.abs(m.crumbBox - m.cap), `its box is the row less 5rem (${m.crumbBox} vs ${m.cap})`).toBeLessThanOrEqual(1);
          // Final review I-1: the title is whole but the heading draws an ellipsis (the crumb's), so the title is the toggle
          // that reads it: a plain click opens the heading and the crumb shows whole.
          expect(m.tag, 'the heading is cut, so the title is the toggle').toBe('BUTTON');
          expect(m.expanded).toBe('false');
          await page.click('.chat-head .chat-title-text');
          await page.waitForFunction(() => document.querySelector('.chat-head .chat-title-text')?.getAttribute('aria-expanded') === 'true');
          const open = await page.evaluate(() => {
            const { cut } = (window as unknown as { __crumb: Reads }).__crumb;
            const crumb = document.querySelector<HTMLElement>('.chat-head .chat-crumb')!;
            return { crumbCut: cut(crumb), scroll: crumb.scrollWidth, client: crumb.clientWidth, text: crumb.textContent };
          });
          expect(open.crumbCut, 'open: the crumb reads whole by both checks').toBe(false);
          expect(open.scroll).toBeLessThanOrEqual(open.client);
          expect(open.text, 'its text is the project').toBe(LONG_PROJECT);
        } else {
          expect(m.crumbCut, `whole at 1280, and in Refined (box ${m.crumbBox} px, row less 5rem ${m.cap} px)`).toBe(false);
          expect(m.tag, 'nothing is cut here: the title is a plain span').toBe('SPAN');
          expect(m.expanded).toBeNull();
        }
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  for (const view of views([900]).filter((v) => v.skin === INSTRUMENT)) {
    it(`a project name that fits the row less the floor stays whole beside a short title at 900 (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view, FITS_SHORT.id, CRUMB_FIXTURE);
      try {
        await installReads(page);
        const m = await page.evaluate(() => {
          const { cut } = (window as unknown as { __crumb: Reads }).__crumb;
          const crumb = document.querySelector<HTMLElement>('.chat-head .chat-crumb')!;
          const title = document.querySelector<HTMLElement>('.chat-head .chat-title-text')!;
          const r = document.createRange();
          r.selectNodeContents(crumb);
          return {
            crumbCut: cut(crumb), crumbText: crumb.textContent, titleCut: cut(title), titleText: title.textContent,
            box: crumb.getBoundingClientRect().width, text: r.getBoundingClientRect().width,
          };
        });
        expect(m.crumbText).toBe(FITS_SHORT.project);
        expect(m.crumbCut, `the crumb is whole (box ${m.box} px, text ${m.text} px)`).toBe(false);
        expect(m.titleText).toBe('ws-e');
        expect(m.titleCut, 'the title is whole').toBe(false);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  for (const view of views([390]).filter((v) => v.skin === INSTRUMENT)) {
    it(`a project name just under the trigger stays whole at 390, and just over it gives way (${named(view)})`, async () => {
      const read = async (id: string) => {
        const { ctx, page, errors } = await openSession(view, id, CRUMB_FIXTURE);
        try {
          await installReads(page);
          const m = await page.evaluate(() => {
            const { cut, floorOf, capOf } = (window as unknown as { __crumb: Reads }).__crumb;
            const crumb = document.querySelector<HTMLElement>('.chat-head .chat-crumb')!;
            return {
              crumbCut: cut(crumb), crumbBox: crumb.getBoundingClientRect().width, cap: capOf(), floor: floorOf(),
              title: document.querySelector<HTMLElement>('.chat-head .chat-title-text')!.getBoundingClientRect().width,
            };
          });
          expect(errors).toEqual([]);
          return m;
        } finally {
          await ctx.close();
        }
      };
      const under = await read(UNDER.id);
      expect(under.crumbCut, 'just under the trigger the crumb is whole').toBe(false);
      expect(under.title, 'and the title keeps its floor').toBeGreaterThanOrEqual(under.floor - 0.5);
      const over = await read(OVER.id);
      expect(over.crumbCut, 'just over it the crumb gives way').toBe(true);
      expect(Math.abs(over.crumbBox - over.cap), `at the row less 5rem (${over.crumbBox} vs ${over.cap})`).toBeLessThanOrEqual(1);
    });

    // Final review I-1, at a phone: a project just over the trigger beside a short title cuts the crumb only, and the title is
    // the toggle that opens it.
    it(`a project name just over the trigger beside a short title: the title opens the cut crumb at 390 (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view, OVER_SHORT.id, CRUMB_FIXTURE);
      try {
        await installReads(page);
        const closed = await page.evaluate(() => {
          const { cut } = (window as unknown as { __crumb: Reads }).__crumb;
          const crumb = document.querySelector<HTMLElement>('.chat-head .chat-crumb')!;
          const title = document.querySelector<HTMLElement>('.chat-head .chat-title-text')!;
          return {
            crumbCut: cut(crumb), titleCut: cut(title), tag: title.tagName, expanded: title.getAttribute('aria-expanded'),
            text: title.textContent,
          };
        });
        expect(closed.text).toBe('ws-e');
        expect(closed.titleCut, 'the title is whole').toBe(false);
        expect(closed.crumbCut, 'the crumb is cut').toBe(true);
        expect(closed.tag, 'so the title is the toggle').toBe('BUTTON');
        expect(closed.expanded).toBe('false');
        await page.click('.chat-head .chat-title-text');
        await page.waitForFunction(() => document.querySelector('.chat-head .chat-title-text')?.getAttribute('aria-expanded') === 'true');
        const open = await page.evaluate(() => {
          const { cut } = (window as unknown as { __crumb: Reads }).__crumb;
          const crumb = document.querySelector<HTMLElement>('.chat-head .chat-crumb')!;
          return { crumbCut: cut(crumb), text: crumb.textContent };
        });
        expect(open.crumbCut, 'open: the crumb reads whole').toBe(false);
        expect(open.text).toBe(OVER_SHORT.project);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    // Final review O-1: an unbreakable project name (no hyphen to wrap at) is cut when closed, and the open heading wraps it
    // anywhere, so opening reads it whole.
    it(`an unbreakable project name reads whole when the title is opened at 390 (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSession(view, UNBREAKABLE.id, CRUMB_FIXTURE);
      try {
        const closed = await page.evaluate(() => {
          const crumb = document.querySelector<HTMLElement>('.chat-head .chat-crumb')!;
          return { cut: crumb.scrollWidth > crumb.clientWidth, tag: document.querySelector('.chat-head .chat-title-text')!.tagName };
        });
        expect(closed.cut, 'closed, the crumb is cut').toBe(true);
        expect(closed.tag).toBe('BUTTON');
        await page.click('.chat-head .chat-title-text');
        await page.waitForFunction(() => document.querySelector('.chat-head .chat-title-text')?.getAttribute('aria-expanded') === 'true');
        const open = await page.evaluate(() => {
          const crumb = document.querySelector<HTMLElement>('.chat-head .chat-crumb')!;
          return { scroll: crumb.scrollWidth, client: crumb.clientWidth, text: crumb.textContent };
        });
        expect(open.text).toBe(UNBREAKABLE.project);
        expect(open.scroll, `open: the crumb reads whole (${open.scroll} vs ${open.client})`).toBeLessThanOrEqual(open.client + 1);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

describe("Instrument's interim header at 1280 and at 900 is no taller than its one line", () => {
  const ceilings: { width: number; px: (theme: string) => number; why: string }[] = [
    { width: 1280, px: () => HEAD_1280_PX, why: 'one line' },
    { width: 900, px: () => HEAD_900_PX, why: 'one line' },
  ];
  for (const { width, px, why } of ceilings) {
    for (const theme of THEMES) {
      it(`${width}px, ${theme}`, async () => {
        const { ctx, page, errors } = await openSession({ skin: INSTRUMENT, theme, width }, WS_DESK.id);
        try {
          const h = await page.evaluate(() => document.querySelector<HTMLElement>('.chat-head')!.getBoundingClientRect().height);
          expect(h, `.chat-head height at ${width} in ${theme} (${why} ${px(theme)})`).toBeLessThanOrEqual(px(theme));
          expect(errors).toEqual([]);
        } finally {
          await ctx.close();
        }
      });
    }
  }
});

// THE BEFORE AND AFTER PICTURES (session overview card, plan wave D, task D3): with `CCRC_SHOTS=<dir>` this case saves the
// session screen of the workspace session at 390, 900 and 1440, in both skins and both palettes
// (`header-<skin>-<theme>-<width>.png`), the same views over `main` and over the branch. Without it the case only holds that
// each view draws its header.
describe('the header, pictured at 390, 900 and 1440', () => {
  for (const view of views([390, 900, 1440])) {
    it(named(view), async () => {
      const { ctx, page, errors } = await openSession(view, WS_DESK.id);
      try {
        expect(await page.evaluate(() => document.querySelector('.chat-head') !== null)).toBe(true);
        const shots = process.env['CCRC_SHOTS'];
        if (shots !== undefined && shots !== '') {
          mkdirSync(shots, { recursive: true });
          await page.screenshot({ path: path.join(shots, `header-${view.skin}-${view.theme}-${view.width}.png`) });
        }
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

// @promise OVD-S67, OVD-S68, OVD-S69, OVD-S70, OVD-S72
it('coordinator context follows the binding, preserves drafts and scopes waiting across widths', async () => {
  for (const skin of SKINS) for (const width of [390, 1280, 1920]) {
    const session = { ...MAIN, role: 'coordinator' };
    const row = { slug: 'current', title: LONG_NAME, boundSession: MAIN.id, claimedBy: MAIN.id, currentWave: null, waveOf: null,
      waves: { working: 0, waiting: 0, queued: 0, done: 0, failed: 0 }, lastMoveAt: NOW, ending: null };
    const index = { ok: true, closedToday: { operator: 0, sweep: 0, coordinator: 0 }, programmes: [row] };
    const member = { slug: row.slug, title: row.title, state: 'active', homeProject: null };
    const project = { id: 4, name: 'Operations', createdAt: 0, repositories: [], poolOf: null, trackerOf: null, programmes: [member],
      counts: { repositories: 0, programmes: 1, liveProgrammes: 1, openRuns: 0 } };
    const item = { id: 1, program: 'current', runId: null, kind: 'do', title: 'Approve', why: 'Pending', how: ['Review'],
      options: null, recommended: null, recommendedWhy: null, neededBy: 'blocking', soonLabel: null, state: 'open', stale: false,
      raisedAt: NOW, tickedAt: null, closedAt: null, answer: null, note: null, secretSlot: null, secretSet: null, history: [] };
    const waiting = { items: [item, { ...item, id: 2, program: 'other' }], cleared: [], goals: [] };
    const older = { id: 1, program: 'other', programTitle: row.title, state: 'working', sessionId: null, claimedBy: MAIN.id,
      kind: 'work', openedAt: NOW, closedAt: null, items: { done: 0, total: 1 }, project: MAIN.project };
    const { page, ctx } = await openSession({ width, theme: PHOSPHOR, skin }, MAIN.id, {
      api: { ...FIXTURE.api, '/api/programmes': index, '/api/products': { ok: true, products: [project], unassigned: [] } },
      fleetFrames: [{ type: 'fleet', sessions: [session] }, { type: 'runs', runs: [older] }, { type: 'waiting', waiting }],
      onSessionSocket: (ws) => ws.send(JSON.stringify({ type: 'backlog', uuid: 'u', file: '/w/t.jsonl', offset: 1, events: [], missing: false })),
    });
    try {
      const head = page.locator('.chat-head');
      const link = head.locator('a[href="/programmes/current"]');
      expect(await link.isVisible()).toBe(true);
      expect(await link.textContent()).toContain(LONG_NAME);
      expect((await link.boundingBox())!.width).toBeGreaterThan(90);
      await link.focus();
      expect(await link.evaluate((node) => node === document.activeElement)).toBe(true);
      expect(await head.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
      if (width >= 1280) expect(await head.locator('a[href="/projects/4"]').textContent()).toContain('Operations');
      expect((await head.locator('a[href="/programmes/current/waiting"]').textContent())?.trim()).toBe('1');
      const overview = page.locator('.overview-handle:visible, .keycap--overview:visible').first();
      if (await overview.getAttribute('aria-expanded') !== 'true') await overview.click();
      await page.locator('.conversation-trail[aria-label="Programme overview links"] a[href="/programmes/current"]').waitFor({ timeout: 3000 });
      expect(await page.locator('a[href="/programmes/current"]:visible').count()).toBeGreaterThan(1);
      await page.keyboard.press('Escape');
      const draft = page.locator('.chat textarea:visible').first();
      await draft.fill('keep my draft');
      const refresh = async () => {
        const reply = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/programmes', { timeout: 5000 });
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        await reply;
        await page.waitForTimeout(150);
      };
      index.programmes.push({ ...row, slug: 'other' });
      await refresh();
      expect(await head.locator('a[href^="/programmes/"]').count()).toBe(0);
      index.programmes = [{ ...row, boundSession: 'replacement', claimedBy: 'replacement' }];
      await refresh();
      expect(await page.locator('.chat').innerText()).toMatch(/handed over|now coordinates|now coordinated/i);
      expect(await draft.inputValue()).toBe('keep my draft');
      expect(await draft.evaluate((node) => node === document.activeElement)).toBe(true);
      expect(new URL(page.url()).pathname).toBe('/s/' + MAIN.id);
    } finally { await ctx.close(); }
  }
}, 90_000);

// @promise OVD-S71
it('coordinator context retains a worker’s own bound programme in the overview', async () => {
  const worker = { ...WS_DESK, role: 'child', openRun: { id: 7, state: 'working', claimedBy: MAIN.id } };
  const run = { id: 7, program: 'worker-plan', programTitle: 'Worker plan', state: 'working', sessionId: worker.id,
    claimedBy: MAIN.id, kind: 'work', openedAt: NOW, closedAt: null, items: { done: 0, total: 1 }, project: worker.project };
  const { page, ctx } = await openSession({ skin: REFINED, theme: PHOSPHOR, width: 390 }, worker.id, {
    api: FIXTURE.api, fleetFrames: [{ type: 'fleet', sessions: [worker, MAIN] }, { type: 'runs', runs: [run] }],
  });
  try {
    await page.locator('.overview-handle').click();
    expect(await page.locator('a[href="/programmes/worker-plan"]:visible').count()).toBeGreaterThan(0);
  } finally { await ctx.close(); }
});
