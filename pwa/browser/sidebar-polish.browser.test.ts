// The console visual polish, round 2 part A: the sidebar (desktop polish wave 227; spec 2026-12-01
// `overlord-console-visual-polish-design` §3.1, row R2-A), measured in a real Chrome over the production build.
//
// The fixture is session-polish's stress session (`session-polish.browser.test.ts`'s `POLISH_FIXTURE`, rebuilt here
// field for field, because importing a test file would run its cases too): a 96-character title, a worker stalled at 95%
// context three hours ago ("working · ctx 95% · stalled 3h" on its row), an open PR, and an idle second session. The
// sidebar is the fleet column: beside the session screen at a desk (1280), and the fleet list itself below the 900 px desk
// breakpoint, where the phone opens it (320, 390 and 768). Every view, both skins, Phosphor & Ink and light, says:
//
//   1. the status line is ONE line, and no two of its words' boxes overlap (main wrapped "3h" under and over the words
//      beside it at 1280); the attention words are drawn whole (a state word that cannot fit drops whole first); its whole text is the
//      line's `title` and the row button's description;
//   2. the class chooser is the design system's own control, never the browser's raw `<select>`, no taller than the
//      select's 44 px tap floor, and at that floor on a phone;
//   3. the column's top (the session count, the runs line, New project, the class chooser and the bucket counts) is at
//      most two lines at a desk and three on a phone, where the count is the page head's, on the lockup's line. On the
//      desk runs line New project is its "+" icon, named and titled "New project" (the coordinator's ruling: a busy
//      fleet's count, door and New project need about 412 px of the 287 px column, so a busy top still wraps; it is
//      held clear and whole by console-spacing.browser.test.ts's busy case).
//
// `CCRC_SHOTS=<a directory>` keeps one picture per view (`sidebar-<skin>-<theme>-<width>.png`, and Instrument's desk in
// Project mode as `sidebar-<skin>-<theme>-<width>-project.png`) and writes every view's figures to
// `sidebar-figures.json` there. Pictures come only from this fixture; none is committed.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/sidebar-polish.browser.test.ts )`.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@ccrc/ui';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type AppView, type DistServer, type OpenedApp } from './app';
import { openQuietGroup } from './quietGroupOpen';
import type { SessionBucket, SessionStatus } from '../../shared/api';
import { fleetSession } from '../test/fleetFixture';
import { servedSocket } from '../test/wirePairing';

const THEMES = [PHOSPHOR, 'light'];
const SKINS = [REFINED, INSTRUMENT];
const WIDTHS = [320, 390, 768, 1280];
const VIEWS: AppView[] = SKINS.flatMap((skin) => THEMES.flatMap((theme) => WIDTHS.map((width) => ({ skin, theme, width }))));
const named = (v: AppView): string => `${v.skin}, ${v.theme}, ${v.width}px`;
/** The desk breakpoint: from here the fleet column stands beside the session screen. */
const DESK_PX = 900;
/** Below this the runs line's New project is its "+" (`fleet.css`'s narrowest-phone block). */
const NARROW_PX = 360;

// ---- the fixture: session-polish's stress session, neutral names ---------------------------------------------------
const NOW_MS = Date.now();
const TS = new Date(NOW_MS - 600_000).toISOString();
const TITLE = `ws-a-${'a-long-session-title-'.repeat(5)}`.slice(0, 96);
const WORKDIR = `/w/project-a/${'deep-folder/'.repeat(10)}`.slice(0, 120);
const SESSION = fleetSession({
  id: 'project-a-ws-a', wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: WORKDIR, workspace: 'ws-a',
  name: TITLE, status: 'busy', bucket: 'working', hookState: 'waiting', started: true,
  // The actionable fault: a busy session at a high context whose last turn boundary is three hours old reads `stalled`.
  ctxPct: 95, statusUpdatedAt: NOW_MS - 3 * 3_600_000,
  model: 'claude-opus-5-5', effort: 'high', branch: 'ws/ws-a',
  pr: {
    phase: 'open', number: 123, url: null, title: null, checks: 'pass', checkNames: null, ahead: 1, reason: null,
    checkedAt: null, mergedAt: null, retryAt: null,
  },
});
const NO_PR = fleetSession({
  ...SESSION, id: 'project-a-ws-b', workspace: 'ws-b', name: 'ws-b', pr: null, status: 'idle', bucket: 'idle', ctxPct: 20,
  statusUpdatedAt: NOW_MS - 60_000,
});
/** A main checkout (wave 276, A): no workspace, no PR, no hold, on `main`, in the stress row's state and context, stalled
 *  `stalledMs` before the file loaded (`flushFixture` re-stamps it when a case opens it). */
const mainCheckout = (id: string, name: string, stalledMs: number): ReturnType<typeof fleetSession> =>
  fleetSession({
    ...SESSION, id, workspace: null, name, pr: null, held: null, branch: 'main', statusUpdatedAt: NOW_MS - stalledMs,
  });
const MAIN_STALL_MS = 3 * 3_600_000 + 75_000;
const MAIN_LONG_STALL_MS = 13 * 3_600_000 + 59 * 60_000;
/** The state word fits whole beside "ctx 95% · stalled 3h 1m" at Instrument's desk as drawn. */
const MAIN = mainCheckout('project-a-1', 'project-a-main-checkout-name', MAIN_STALL_MS);
/** "ctx 95% · stalled 13h 59m": the state word drops whole, so the attention words stand alone on the line. */
const MAIN_LONG = mainCheckout('project-a-2', 'project-a-other-checkout-name', MAIN_LONG_STALL_MS);
const WORDS = ['the', 'header', 'names', 'the', 'session', 'and', 'the', 'transcript', 'is', 'the', 'work'];
const PARAGRAPH = Array.from({ length: 120 }, (_, i) => WORDS[i % WORDS.length]).join(' ') + '.';
const backlog = (): object => ({
  type: 'backlog', uuid: 'u-1', offset: 1, file: '/w/t.jsonl', missing: false, searchComplete: true, fileMeasured: true,
  events: [
    { kind: 'user', uuid: 'q1', ts: TS, text: 'Please check the modules and report what you find.' },
    { kind: 'assistant', uuid: 'a1', ts: TS, text: PARAGRAPH },
  ],
});
const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': {
      accounts: [{
        wrapper: 'lane-a', five: 40, seven: 50, ts: Math.floor(NOW_MS / 1000), fiveResetAt: null, sevenResetAt: null,
        fiveRolledOver: false, sevenRolledOver: false, disabled: false, authDead: false,
      }],
      projected: null,
      roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', pool: null, homeAble: true, hidden: false }],
    },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a' }] },
    '/api/runs': [], '/api/claims': [],
  },
  fleetFrames: [{ type: 'fleet', sessions: [SESSION, NO_PR] }],
};

/** A busy fleet (the coordinator's ruling on ask 965: the normal case, so its top is measured too): the stress session and
 *  five more in two projects and four buckets, and two open runs, so the count reads "6 sessions · 2 waiting" and the
 *  runs door "Runs · 2 active", console-spacing's busy words. */
const busyRow = (id: string, project: string, bucket: SessionBucket, status: SessionStatus, extra: object = {}): ReturnType<typeof fleetSession> =>
  fleetSession({
    ...NO_PR, id, project, workspace: id, name: id, workdir: `/w/${project}/${id}`, branch: `ws/${id}`, bucket, status,
    ...extra,
  });
const busyRun = (id: number, program: string, sessionId: string): object => ({
  id, program, programTitle: program, wave: 2, waveOf: 5, project: 'project-a', homeProject: 'project-a', sessionId,
  workspace: sessionId, branch: `ws/${sessionId}`, state: 'working', kind: 'work', reviews: null, claimedBy: sessionId,
  resumed: false, clearedAt: null, openedAt: NOW_MS - 3_600_000, dispatchStartedAt: null, dispatchedAt: NOW_MS - 3_000_000,
  closedAt: null, handoffCommit: null, items: { done: 0, total: 0 }, unreadMail: 0,
  health: { mailOutstanding: 0, mailParked: 0, mailReplayMax: 0, doneRejects: 0, lastRejectCode: null, briefQueued: false,
    clearError: null, coordKickoffPendingSince: null },
  childReclaim: null, reviewCap: null, hadChild: false,
});
const BUSY_RUNS = [busyRun(100, 'prog-a', 'project-a-ws-c'), busyRun(101, 'prog-b', 'project-a-ws-d')];
/** The busy fleet, built when a case opens it (fix round 1, F1): the stress session stalled 3h 1m 15s ago, so its marker
 *  reads the review's longer "stalled 3h 1m" for the next 44 s, long enough for the case to open and measure it. */
const busyFixture = (): AppFixture => ({
  api: { ...FIXTURE.api, '/api/runs': BUSY_RUNS },
  fleetFrames: [
    { type: 'fleet', sessions: [
      { ...SESSION, statusUpdatedAt: Date.now() - (3 * 3_600_000 + 75_000) }, NO_PR,
      busyRow('project-a-ws-c', 'project-a', 'attention', 'idle', { dialogPending: true, hookState: 'waiting', askSummary: 'Which branch?' }),
      busyRow('project-a-ws-d', 'project-a', 'attention', 'idle', { dialogPending: true, hookState: 'waiting', askSummary: 'Which order?' }),
      busyRow('project-b-ws-e', 'project-b', 'working', 'busy'),
      busyRow('project-b-ws-f', 'project-b', 'dead', 'dead'),
    ] },
    { type: 'runs', runs: BUSY_RUNS },
  ],
});

/** The single fixture's api with the stress row, a main checkout whose state word fits, one whose state word drops, and
 *  the idle row; each stall is stamped when a case opens it, so a long run does not move a row's minute (wave 276). */
const flushFixture = (): AppFixture => {
  const now = Date.now();
  return {
    api: FIXTURE.api,
    fleetFrames: [{
      type: 'fleet',
      sessions: [
        { ...SESSION, statusUpdatedAt: now - MAIN_STALL_MS },
        { ...MAIN, statusUpdatedAt: now - MAIN_STALL_MS },
        { ...MAIN_LONG, statusUpdatedAt: now - MAIN_LONG_STALL_MS },
        NO_PR,
      ],
    }],
  };
};

// ---- the measure ---------------------------------------------------------------------------------------------------
export interface StatusLine {
  /** The line's text, as drawn (the cells' middots are CSS, so they are not in it). */
  text: string;
  /** How many distinct line boxes its words sit on. */
  lines: number;
  /** Pairs of its words whose boxes overlap, as `a / b`. */
  overlaps: string[];
  /** The line's own `title`. */
  title: string | null;
  /** The row's button's description (`aria-description`), or null. */
  described: string | null;
  /** The attention words (the marker cell) are cut: its text is wider than its drawn box. */
  markerCut: boolean;
  /** The state word as drawn (fix round 1, F1): `whole`, `none` (dropped whole, nothing of it drawn) or `cut` (a
   *  fragment or a sliver of it drawn). */
  state: 'whole' | 'none' | 'cut';
  /** The state word's text, whatever is drawn. */
  stateWord: string;
  /** The state word's `::after` content, its drawn middot (fix round 2): `"·"`, or `none`. */
  stateDot: string;
  /** The gap from the attention words' right edge to the row body's right edge, in px, or null with no marker (fix
   *  round 2: Instrument's desk Status view ends every row's status flush right). */
  markerGap: number | null;
  /** Where the leftmost drawn word of the line starts, from the row body's content-box left, in px (wave 276, B: the line
   *  packs from its start, so with nothing to fill the line's left it reads 0 wherever the line is not floated right). */
  lineStart: number;
  /** The px from the right edge of the state word's text (a range over its text node, which leaves out the `::after`) to
   *  the left edge of the attention words' text, or null unless `state` is `whole` (wave 276, D: the middot drawn in the
   *  marker's mono font has the room the marker's own middots have). */
  wordGap: number | null;
  /** The line's `overflow-clip-margin`, in px (wave 276, F): `NaN` where it does not parse, so a missing margin is never
   *  read as one. fleet.css's `.sess-meta` sets 12. */
  clipMargin: number;
  /** The state word's `::after` as painted (wave 276, F): `visible` is true when its `visibility` is `visible`, its
   *  `display` is not `none` and its colour's alpha is above 0; `contrast` is its colour against the state word's composited
   *  ground (every ancestor's background alpha-composited to the first opaque one), WCAG 2, to two decimals (`NaN` where a
   *  colour does not parse). Null where the state word draws no middot. */
  dotPaint: { visible: boolean; contrast: number } | null;
}
export interface SidebarFigures {
  /** `#fleet`'s `--row-h`, in px (Instrument's dense row; 32 under a fine pointer), measured as the height of a box that
   *  takes it. */
  rowH: number;
  /** Instrument's desk door, `.ins-head-row .fleet-new-project`, or null where it is not drawn. */
  deskDoor: { height: number; width: number } | null;
  /** The stalled row's status line. */
  status: StatusLine | null;
  /** `<select>` elements in the fleet column. */
  selects: number;
  /** The class chooser's trigger: its accessible name, or null when none is drawn. */
  chooser: string | null;
  /** The trigger's drawn height, or null when none is drawn. */
  chooserHeight: number | null;
  /** How many lines the column's top takes (the count, the runs line, New project, the chooser, the bucket counts). */
  topLines: number;
  /** Each of those lines, its parts' words, top to bottom. */
  top: string[];
  /** The top's parts whose words are cut (wider than their drawn box): the count, the runs door, a bucket chip. */
  topCut: string[];
  /** Pairs of the top's boxes drawn over each other, as `a / b`. */
  topOverlaps: string[];
  /** The New project door on the runs line, or null where it rides another row (Instrument's desk head row). */
  newProject: { name: string | null; title: string | null; words: string; width: number } | null;
  /** The bucket counts' chips on the chooser's line and after it, their words and drawn heights (fix round 1, F2). */
  chips: { text: string; height: number }[];
  pageOverflowX: boolean;
}

/** The status line of the row whose name holds `rowName`, or null where no such row (or no status line) is drawn. */
export async function measureStatus(page: Page, rowName: string): Promise<StatusLine | null> {
  return page.evaluate((name: string): StatusLine | null => {
    const fleet = document.querySelector<HTMLElement>('#fleet')!;
    const row = [...fleet.querySelectorAll<HTMLElement>('.sess-line')]
      .find((r) => (r.querySelector('.sess-open')?.textContent ?? '').includes(name));
    const meta = row?.querySelector<HTMLElement>('.sess-body > .sess-meta:not(.sess-meta--context)') ?? null;
    let status: StatusLine | null = null;
    if (row !== undefined && meta !== null) {
      // Each word's DRAWN box: its layout box cut to every box between it and the line (the line included) that clips
      // what overflows it. A word an ellipsis cuts keeps its layout box past its cell's edge, under its neighbour, and
      // none of that part is drawn.
      // `at` names the word's place in the text; an ellipsis can draw one word as two boxes, and a word never overlaps itself.
      const words: { word: string; at: string; r: { left: number; right: number; top: number; bottom: number } }[] = [];
      let node = 0;
      const walker = document.createTreeWalker(meta, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n !== null; n = walker.nextNode(), node += 1) {
        const clips: DOMRect[] = [];
        for (let el = n.parentElement; el !== null; el = el.parentElement) {
          if (getComputedStyle(el).overflowX !== 'visible') clips.push(el.getBoundingClientRect());
          if (el === meta) break;
        }
        const text = n.textContent ?? '';
        for (const m of text.matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(n, m.index);
          range.setEnd(n, m.index + m[0].length);
          for (const raw of range.getClientRects()) {
            const r = { left: raw.left, right: raw.right, top: raw.top, bottom: raw.bottom };
            // Cut by every clipping box on both axes: a word wrapped under a one-line box is not drawn (fix round 1, F1).
            for (const c of clips) {
              r.left = Math.max(r.left, c.left);
              r.right = Math.min(r.right, c.right);
              r.top = Math.max(r.top, c.top);
              r.bottom = Math.min(r.bottom, c.bottom);
            }
            if (r.right - r.left > 0.5 && r.bottom - r.top > 0.5) words.push({ word: m[0], at: `${node}:${m.index}`, r });
          }
        }
      }
      const tops: number[] = [];
      for (const { r } of words) if (!tops.some((t) => Math.abs(t - r.top) < 3)) tops.push(r.top);
      const overlaps: string[] = [];
      for (let i = 0; i < words.length; i += 1) {
        for (let j = i + 1; j < words.length; j += 1) {
          const a = words[i]!.r;
          const b = words[j]!.r;
          const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (words[i]!.at !== words[j]!.at && w > 0.5 && h > 0.5) overlaps.push(`${words[i]!.word} / ${words[j]!.word}`);
        }
      }
      const described = row.querySelector<HTMLElement>('.sess-open')?.getAttribute('aria-description') ?? null;
      const marker = meta.querySelector<HTMLElement>(':scope > .sess-marker');
      // The state word: drawn whole (its box inside the line and no wider than its text), not at all (no part of it inside
      // the line's drawn box), or cut (any other: a fragment, an ellipsis or a sliver).
      const stateEl = meta.querySelector<HTMLElement>(':scope > .sess-state');
      const line = meta.getBoundingClientRect();
      const insideLine = (s: DOMRect): boolean =>
        s.left >= line.left - 0.5 && s.right <= line.right + 0.5 && s.top >= line.top - 0.5 && s.bottom <= line.bottom + 0.5;
      // The line clips at its box plus its `overflow-clip-margin` (.sess-meta's 12 px), so a word in that margin is DRAWN
      // (over the row's next line), not hidden: fix round 2 counts it, where the box alone let a wrapped word pass as gone.
      const clipMargin = Number.parseFloat(getComputedStyle(meta).getPropertyValue('overflow-clip-margin'));
      const margin = Number.isFinite(clipMargin) ? clipMargin : 0;
      // A computed colour as [r, g, b, a] (0-255, a 0-1): `rgb()`/`rgba()`, or `color(srgb …)` in 0-1 where `color-mix()`
      // made it; null where it is neither.
      const parseColour = (s: string): [number, number, number, number] | null => {
        if (s === 'transparent') return [0, 0, 0, 0];
        const unit = s.startsWith('color(srgb');
        if (!unit && !s.startsWith('rgb')) return null;
        const v = (s.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
        if (v.length < 3) return null;
        const k = unit ? 255 : 1;
        return [v[0]! * k, v[1]! * k, v[2]! * k, v[3] ?? 1];
      };
      const luminance = ([r, g, b]: number[]): number => {
        const ch = (x: number): number => { const c = x / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
        return 0.2126 * ch(r!) + 0.7152 * ch(g!) + 0.0722 * ch(b!);
      };
      const over = (top: [number, number, number, number], under: number[]): number[] =>
        [0, 1, 2].map((i) => top[i]! * top[3] + under[i]! * (1 - top[3]));
      let state: StatusLine['state'] = 'none';
      let stateDot = '';
      let dotPaint: StatusLine['dotPaint'] = null;
      if (stateEl !== null) {
        const s = stateEl.getBoundingClientRect();
        const w = Math.min(s.right, line.right + margin) - Math.max(s.left, line.left - margin);
        const h = Math.min(s.bottom, line.bottom + margin) - Math.max(s.top, line.top - margin);
        const drawn = w > 0.5 && h > 0.5;
        state = !drawn ? 'none' : insideLine(s) && stateEl.scrollWidth <= stateEl.clientWidth + 0.5 ? 'whole' : 'cut';
        const dot = getComputedStyle(stateEl, '::after');
        stateDot = dot.content;
        if (stateDot !== 'none' && stateDot !== 'normal') {
          const ink = parseColour(dot.color);
          // The ground: every ancestor's background (the state word's own first), composited down from the first opaque one.
          const layers: [number, number, number, number][] = [];
          let opaque = false;
          for (let el: Element | null = stateEl; el !== null && !opaque; el = el.parentElement) {
            const bg = parseColour(getComputedStyle(el).backgroundColor);
            if (bg === null) { layers.length = 0; layers.push([Number.NaN, Number.NaN, Number.NaN, 1]); break; }
            layers.push(bg);
            opaque = bg[3] >= 1;
          }
          let ground: number[] = [255, 255, 255];
          for (const layer of layers.reverse()) ground = over(layer, ground);
          const seen = ink === null ? Number.NaN : luminance(over(ink, ground));
          const lg = luminance(ground);
          const [hi, lo] = seen >= lg ? [seen, lg] : [lg, seen];
          dotPaint = {
            visible: dot.visibility === 'visible' && dot.display !== 'none' && ink !== null && ink[3] > 0,
            contrast: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100,
          };
        }
      }
      status = {
        text: (meta.textContent ?? '').replace(/\s+/g, ' ').trim(),
        lines: tops.length, overlaps, title: meta.getAttribute('title'), described,
        // Cut also when the line clips it: wrapped off the line, or pushed past either edge (the attention words go last,
        // so the state word may never keep the line while the marker leaves it).
        markerCut: marker === null || marker.scrollWidth > marker.clientWidth + 0.5 || !insideLine(marker.getBoundingClientRect()),
        state, stateWord: (stateEl?.textContent ?? '').trim(), stateDot,
        markerGap: (() => {
          const body = meta.parentElement;
          if (marker === null || body === null) return null;
          const end = body.getBoundingClientRect().right - Number.parseFloat(getComputedStyle(body).paddingRight);
          return Math.round((end - marker.getBoundingClientRect().right) * 10) / 10;
        })(),
        // Wave 276 (B): where the leftmost DRAWN word starts, from the row body's content-box left. NaN (never in range)
        // where no word is drawn.
        lineStart: (() => {
          const body = meta.parentElement;
          if (body === null || words.length === 0) return Number.NaN;
          const b = body.getBoundingClientRect();
          const origin = b.left + Number.parseFloat(getComputedStyle(body).borderLeftWidth) + Number.parseFloat(getComputedStyle(body).paddingLeft);
          return Math.round((Math.min(...words.map((w) => w.r.left)) - origin) * 10) / 10;
        })(),
        // Wave 276 (D): the state word's text (its text nodes only, so the ::after is out) to the marker's text.
        wordGap: (() => {
          if (state !== 'whole' || stateEl === null || marker === null) return null;
          const stateRange = document.createRange();
          stateRange.selectNodeContents(stateEl);
          const markerRange = document.createRange();
          markerRange.selectNodeContents(marker);
          const stateRects = [...stateRange.getClientRects()];
          const markerRects = [...markerRange.getClientRects()];
          if (stateRects.length === 0 || markerRects.length === 0) return null;
          const stateRight = Math.max(...stateRects.map((r) => r.right));
          const markerLeft = Math.min(...markerRects.map((r) => r.left));
          return Math.round((markerLeft - stateRight) * 10) / 10;
        })(),
        clipMargin, dotPaint,
      };
    }
    return status;
  }, rowName);
}

export async function measureSidebar(page: Page): Promise<SidebarFigures> {
  const status = await measureStatus(page, 'a-long-session-title');
  const rest = await page.evaluate((): Omit<SidebarFigures, 'status'> => {
    const fleet = document.querySelector<HTMLElement>('#fleet')!;
    // ---- 2. the chooser
    const selects = fleet.querySelectorAll('select').length;
    const trigger = [...fleet.querySelectorAll<HTMLElement>('button, select')]
      .find((b) => /^Class\b/.test(b.getAttribute('aria-label') ?? ''));
    const chooser = trigger === undefined ? null : trigger.getAttribute('aria-label');
    const chooserHeight = trigger === undefined ? null : trigger.getBoundingClientRect().height;
    // ---- 3. the column's top: the drawn boxes of its parts, in rows that do not overlap vertically
    const PARTS = '.fleet-count, .fleet-runs-line, .fleet-chooser-line, .fleet-top-line, .bucket-bar, .ins-head-row, .ins-chooser-line, .ins-tabs, [role="tablist"]';
    // Each part's controls (one box each), and every run of text outside a control (a count, a bucket's word).
    const CONTROL = 'button, select, a, input, [role="radio"]';
    const boxes: { top: number; bottom: number; left: number; right: number; text: string }[] = [];
    const add = (r: DOMRect, text: string): void => {
      if (r.width >= 1 && r.height >= 1) {
        boxes.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right, text: text.replace(/\s+/g, ' ').trim() });
      }
    };
    // Below the desk the count is the page head's, on the lockup's line (both skins' phone heads), not the list's top.
    const phone = window.innerWidth < 900;
    const parts = [...fleet.querySelectorAll<HTMLElement>(PARTS)]
      .filter((p) => p.parentElement?.closest(PARTS) == null && !(phone && p.matches('.fleet-count')));
    for (const part of parts) {
      for (const c of part.querySelectorAll<HTMLElement>(CONTROL)) {
        if (c.parentElement?.closest(CONTROL) == null) add(c.getBoundingClientRect(), c.getAttribute('aria-label') ?? c.textContent ?? '');
      }
      const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
        const host = n.parentElement;
        if (host === null || host.closest(CONTROL) !== null || host.closest('.sr-only') !== null) continue;
        if ((n.textContent ?? '').trim() === '') continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) add(r, n.textContent ?? '');
      }
    }
    const topCut = [...fleet.querySelectorAll<HTMLElement>('.fleet-count, .fleet-runs-row, .bucket-head')]
      .filter((e) => e.getBoundingClientRect().width > 0 && e.scrollWidth > e.clientWidth + 0.5)
      .map((e) => `${(e.textContent ?? '').replace(/\s+/g, ' ').trim()} (${e.scrollWidth - e.clientWidth}px past its ${e.clientWidth}px)`);
    const topOverlaps: string[] = [];
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 0.5 && h > 0.5) topOverlaps.push(`${a.text} / ${b.text}`);
      }
    }
    boxes.sort((a, b) => a.top - b.top);
    const rows: { top: number; bottom: number; text: string[] }[] = [];
    for (const b of boxes) {
      const last = rows.at(-1);
      // A box that starts above the row's bottom (less a 2 px kiss) shares that row.
      if (last !== undefined && b.top < last.bottom - 2) {
        last.bottom = Math.max(last.bottom, b.bottom);
        last.text.push(b.text);
      } else rows.push({ top: b.top, bottom: b.bottom, text: [b.text] });
    }
    const door = fleet.querySelector<HTMLElement>('.fleet-runs-line .fleet-new-project');
    const newProject = door === null ? null : {
      name: door.getAttribute('aria-label') ?? (door.textContent ?? '').trim(), title: door.getAttribute('title'),
      // The words a reader sees (`innerText` leaves out a hidden span), not every text node.
      words: door.innerText.trim(), width: door.getBoundingClientRect().width,
    };
    const chips = [...fleet.querySelectorAll<HTMLElement>('.bucket-bar .bucket-head')]
      .filter((c) => c.getBoundingClientRect().width > 0)
      .map((c) => ({ text: (c.textContent ?? '').replace(/\s+/g, ' ').trim(), height: c.getBoundingClientRect().height }));
    // `--row-h` as a height: a probe box that takes it, so a `calc()` or a nested `var()` is resolved by the layout.
    const probe = document.createElement('div');
    probe.style.cssText = 'height: var(--row-h); width: 0; visibility: hidden; position: absolute;';
    fleet.appendChild(probe);
    const rowH = probe.getBoundingClientRect().height;
    probe.remove();
    const deskDoorEl = fleet.querySelector<HTMLElement>('.ins-head-row .fleet-new-project');
    const deskDoor = deskDoorEl === null ? null : (() => {
      const r = deskDoorEl.getBoundingClientRect();
      return { height: r.height, width: r.width };
    })();
    return {
      rowH, deskDoor,
      selects, chooser, chooserHeight, topLines: rows.length, top: rows.map((r) => r.text.filter((t) => t !== '').join(' | ')),
      topCut, topOverlaps,
      newProject, chips, pageOverflowX: document.documentElement.scrollWidth > window.innerWidth + 0.5,
    };
  });
  return { status, ...rest };
}

let dist: string | undefined;
let server: DistServer | undefined;
let browser: Browser | undefined;
const figures: Record<string, SidebarFigures> = {};

beforeAll(async () => {
  const executablePath = resolveChrome(); // throws on a box with no Chrome: red, never skipped
  dist = sharedDist();
  server = await serveDist(dist);
  browser = await chromium.launch({ executablePath, headless: true });
}, 180_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
  const shots = process.env['CCRC_SHOTS'];
  if (shots !== undefined && shots !== '' && Object.keys(figures).length > 0) {
    mkdirSync(shots, { recursive: true });
    writeFileSync(path.join(shots, 'sidebar-figures.json'), `${JSON.stringify(figures, null, 2)}\n`);
  }
});

/** Open the sidebar at `view`: the session screen at a desk (the fleet column beside it), the fleet list below it, at `/fleet`
 *  (the console's home is Projects since programme console C1, so a phone reaches the fleet list by its own path). */
async function openSidebar(view: AppView, fixture: AppFixture = FIXTURE): Promise<OpenedApp> {
  const opened = await openApp(browser!, view, fixture);
  // The busy fixture's open runs lead the list with programmes, so the stalled stress session, in no programme, sits in the
  // quiet group (wave 250); a fleet with no open run leads by project and reads no fold key.
  await openQuietGroup(opened.ctx);
  await opened.ctx.routeWebSocket(/\/ws\/session\//, (ws) => {
    servedSocket(ws);
    for (const frame of [backlog(), { type: 'status', status: 'busy', statusUpdatedAt: null }]) ws.send(JSON.stringify(frame));
  });
  const { page } = opened;
  await page.goto(`${server!.origin}${view.width >= DESK_PX ? `/s/${SESSION.id}` : '/fleet'}`);
  await page.waitForSelector('#fleet .sess-line .sess-meta', { timeout: 30_000 });
  await page.waitForTimeout(600); // the first layout, the fonts and the fleet frame settle
  return opened;
}

/** Instrument draws the class chooser in its Project mode at a desk: choose that mode. */
async function projectMode(page: Page): Promise<void> {
  await page.click('#fleet [role="radio"]:has-text("Project")');
  await page.waitForSelector('#fleet .proj-card, #fleet .fleet-list', { timeout: 20_000 });
  await page.waitForTimeout(300);
}

const shotsDir = (): string | null => {
  const shots = process.env['CCRC_SHOTS'];
  return shots === undefined || shots === '' ? null : shots;
};

async function keep(page: Page, view: AppView, m: SidebarFigures, suffix = ''): Promise<void> {
  figures[`${view.skin}-${view.theme}-${view.width}${suffix}`] = m;
  const shots = shotsDir();
  if (shots === null) return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: path.join(shots, `sidebar-${view.skin}-${view.theme}-${view.width}${suffix}.png`) });
}

/** Wave 276 (F): where the state word draws its middot, the dot is the middot, it is painted (not hidden, not
 *  transparent) and it reads at 4.5:1 on the ground it is drawn on. */
function expectDotDrawn(s: StatusLine, when: string): void {
  expect(s.stateDot, `${when}: the state word's middot`).toBe('"·"');
  expect(s.dotPaint?.visible, `${when}: the middot is painted (${JSON.stringify(s.dotPaint)})`).toBe(true);
  expect(s.dotPaint?.contrast, `${when}: the middot's contrast on its ground`).toBeGreaterThanOrEqual(4.5);
}
/** Wave 276 (F): the status line keeps fleet.css's 12 px `overflow-clip-margin` (a missing or unparsed one is NaN). */
function expectClipMargin(s: StatusLine, when: string): void {
  expect(s.clipMargin, `${when}: the status line's overflow-clip-margin`).toBe(12);
}
/** Wave 276 (F): the attention words end at the row's right edge, neither short of it nor past it. */
function expectFlushRight(s: StatusLine, when: string): void {
  expect(s.markerGap, `${when}: the attention words' gap to the row's right edge`).toBeGreaterThanOrEqual(-0.5);
  expect(s.markerGap, `${when}: the attention words' gap to the row's right edge`).toBeLessThanOrEqual(1);
}

/** The WCAG 1.4.12 text-spacing overrides, as one stylesheet. */
const TEXT_SPACING =
  '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }';
async function withTextSpacing(page: Page): Promise<void> {
  await page.addStyleTag({ content: TEXT_SPACING });
  await page.waitForTimeout(400);
}

describe('the sidebar, measured in every view', () => {
  for (const view of VIEWS) {
    it(named(view), async () => {
      const { ctx, page, errors } = await openSidebar(view);
      try {
        const views: { m: SidebarFigures; mode: string }[] = [];
        const m = await measureSidebar(page);
        await keep(page, view, m);
        views.push({ m, mode: 'as opened' });
        if (view.skin === INSTRUMENT && view.width >= DESK_PX) {
          await projectMode(page);
          const p = await measureSidebar(page);
          await keep(page, view, p, '-project');
          views.push({ m: p, mode: 'project mode' });
        }
        for (const { m: f, mode } of views) {
          // (1) the status line: one line, no word over another, its whole text on hover and in the row's description.
          expect(f.status, `${mode}: the stalled row's status line is drawn`).not.toBeNull();
          const s = f.status!;
          expect(s.text, `${mode}: the status line's words`).toMatch(/working.*ctx 95%.*stalled 3h/);
          expect(s.lines, `${mode}: the status line takes ${s.lines} lines ("${s.text}")`).toBe(1);
          expect(s.overlaps, `${mode}: words drawn over each other`).toEqual([]);
          // The attention words keep their tone and are cut last: "ctx 95% · stalled 3h" is drawn whole, and only then the
          // state word, which drops whole.
          expect(s.markerCut, `${mode}: the attention words are cut (or not drawn)`).toBe(false);
          // Fix round 1, F1: a state word that cannot fit whole drops whole, never a fragment or a sliver.
          expect(s.state, `${mode}: the state word "${s.stateWord}" is drawn ${s.state}`).not.toBe('cut');
          // Fix round 2: where the line has room (a phone's list at 390 and 768), the state word is drawn whole, with
          // its middot between it and the attention words.
          if (view.width === 390 || view.width === 768) {
            expect(s.state, `${mode}: the state word "${s.stateWord}" with room to spare`).toBe('whole');
            expectDotDrawn(s, mode);
          }
          // Fix round 2: Instrument's desk Status view floats the line right, and every row's status ends flush right,
          // the one whose state word dropped included.
          if (view.skin === INSTRUMENT && view.width >= DESK_PX && mode === 'as opened') expectFlushRight(s, mode);
          // Wave 276 (F): the line's clip margin is fleet.css's 12 px in every view.
          expectClipMargin(s, mode);
          // Wave 276 (B): the line packs from its start, so its first drawn word stands at the row body's left. Instrument's
          // desk Status view floats its lines right on purpose (the flush describe below measures them there).
          if (!(view.skin === INSTRUMENT && view.width >= DESK_PX && mode === 'as opened')) {
            expect(s.lineStart, `${mode}: the status line's first word, from the row body's left`).toBeGreaterThanOrEqual(-0.5);
            expect(s.lineStart, `${mode}: the status line's first word, from the row body's left`).toBeLessThanOrEqual(1);
          }
          // The fixture stalled three hours before the file loaded, so a slow run reads "3h 1m" (measured under load).
          expect(s.title, `${mode}: the status line's title`).toMatch(/^working · ctx 95% · stalled 3h(?: \d+m)?$/);
          expect(s.described ?? '', `${mode}: the row button's description`).toContain(s.title ?? '(no title)');
          // (2) no browser select in the column; the trigger is no taller than the select it replaced (the 44 px tap
          // floor; Instrument's desk draws its row's 32), and a phone keeps that floor.
          expect(f.selects, `${mode}: raw <select> elements in the fleet column`).toBe(0);
          if (f.chooserHeight !== null) {
            expect(f.chooserHeight, `${mode}: the chooser's height`).toBeLessThanOrEqual(44.5);
            if (view.width < DESK_PX) expect(f.chooserHeight, `${mode}: the chooser's tap floor on a phone`).toBeGreaterThanOrEqual(43.5);
          }
          // Wave 276 (F): the floors at a desk. Refined's chooser keeps the 44 px tap floor. Instrument's door and its
          // Project-mode chooser are on its row height (`--row-h`, 32 under a fine pointer by design, not 43.5). The
          // probe's `--row-h` must resolve, or its floor would be 0.
          if (view.width >= DESK_PX) {
            if (view.skin === REFINED) {
              expect(f.chooserHeight, `${mode}: Refined's chooser at a desk`).not.toBeNull();
              expect(f.chooserHeight, `${mode}: Refined's chooser floor at a desk`).toBeGreaterThanOrEqual(43.5);
            } else {
              expect(f.rowH, `${mode}: --row-h resolves to a height`).toBeGreaterThanOrEqual(32);
              expect(f.deskDoor, `${mode}: Instrument's desk New project door is drawn`).not.toBeNull();
              expect(f.deskDoor?.height, `${mode}: Instrument's desk door against --row-h (${f.rowH})`).toBeGreaterThanOrEqual(f.rowH - 0.5);
              if (mode === 'project mode') {
                expect(f.chooserHeight, `${mode}: Instrument's chooser is drawn`).not.toBeNull();
                expect(f.chooserHeight, `${mode}: Instrument's chooser against --row-h (${f.rowH})`).toBeGreaterThanOrEqual(f.rowH - 0.5);
              }
            }
          }
          // Wave 276 (F): the bucket chips keep their own height (20 measured; stretched to the chooser's line they were 32
          // and 44), and a view that draws none is a view that lost them: Refined draws them in every view, Instrument in
          // its desk Project mode. (Instrument's Status view has no bucket bar.)
          if (view.skin === REFINED || mode === 'project mode') {
            expect(f.chips.length, `${mode}: the bucket chips are drawn`).toBeGreaterThanOrEqual(1);
            for (const chip of f.chips) expect(chip.height, `${mode}: the chip "${chip.text}" height: ${JSON.stringify(f.chips)}`).toBeLessThanOrEqual(24);
          }
          // (3) the top: two lines at a desk, three on a phone.
          const cap = view.width >= DESK_PX ? 2 : 3;
          expect(f.topLines, `${mode}: the column's top takes ${f.topLines} lines: ${JSON.stringify(f.top)}`)
            .toBeLessThanOrEqual(cap);
          expect(f.topCut, `${mode}: words cut in the column's top`).toEqual([]);
          expect(f.topOverlaps, `${mode}: the column's top draws boxes over each other`).toEqual([]);
          expect(f.pageOverflowX, `${mode}: the page scrolls sideways`).toBe(false);
          // (3, the coordinator's ruling on a busy fleet's top) New project is a "+" icon on the desk runs line, named and
          // titled "New project", so the count, the Runs door and it share the line more often; the phone keeps its words.
          if (view.skin === REFINED) expect(f.newProject, `${mode}: New project on the runs line`).not.toBeNull();
          if (f.newProject !== null) {
            expect(f.newProject.name, `${mode}: New project's accessible name`).toBe('New project');
            if (view.width >= DESK_PX) {
              expect(f.newProject.words, `${mode}: New project's visible words at a desk`).toBe('');
              expect(f.newProject.title, `${mode}: New project's tooltip at a desk`).toBe('New project');
              expect(f.newProject.width, `${mode}: New project's width at a desk`).toBeLessThanOrEqual(48);
              // Fix round 1, F5: the icon door keeps the 44 px tap floor, as the other icon doors do.
              expect(f.newProject.width, `${mode}: New project's tap target at a desk`).toBeGreaterThanOrEqual(43.5);
            } else if (view.width >= NARROW_PX) {
              expect(f.newProject.words, `${mode}: New project's visible words on a phone`).toBe('New project');
            } else {
              // The narrowest phone: the door's longest word, the chooser and New project with its words need about
              // 295 px of a 288 px line, and the runs words are never cut, so New project is its "+" there too.
              expect(f.newProject.words, `${mode}: New project's visible words below ${NARROW_PX}`).toBe('');
              expect(f.newProject.title, `${mode}: New project's tooltip below ${NARROW_PX}`).toBe('New project');
              expect(f.newProject.width, `${mode}: New project's tap target below ${NARROW_PX}`).toBeGreaterThanOrEqual(43.5);
            }
          }
        }
        // The chooser is drawn where it was: every phone view, Refined's desk, and Instrument's desk in Project mode.
        expect(views.at(-1)!.m.chooser, 'the class chooser').toMatch(/^Class\b/);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

// Wave 276 (A): at Instrument's desk, in the Status view as opened, every row's status ends flush right: the stress row's,
// a main checkout's whose state word fits, and one whose state word drops whole (a main checkout has no context fact, so
// its line was a flex row that packed at the left). Drawn as is, and again under the WCAG 1.4.12 text spacing, which makes
// the lines longer so the state words drop.
describe('every status row at Instrument\'s desk ends flush right', () => {
  for (const theme of THEMES) {
    it(`${INSTRUMENT}, ${theme}, 1280px`, async () => {
      const { ctx, page, errors } = await openSidebar({ skin: INSTRUMENT, theme, width: 1280 }, flushFixture());
      try {
        const rows = ['a-long-session-title', MAIN.name!, MAIN_LONG.name!];
        const measure = async (when: string): Promise<Record<string, StatusLine>> => {
          const got: Record<string, StatusLine> = {};
          for (const name of rows) {
            const s = await measureStatus(page, name);
            expect(s, `${when}: the status line of "${name}" is drawn`).not.toBeNull();
            got[name] = s!;
            expectFlushRight(s!, `${when}: "${name}" (${s!.text})`);
            expectClipMargin(s!, `${when}: "${name}"`);
            // The attention words are cut last: the state word is whole or gone, never cut, and the marker is never cut at 1280.
            expect(s!.state, `${when}: "${name}" (${s!.text}): the state word is never cut`).not.toBe('cut');
            expect(s!.markerCut, `${when}: "${name}" (${s!.text}): the attention words are cut`).toBe(false);
          }
          return got;
        };
        const drawn = await measure('as drawn');
        // F6's pin: the long stall drops its state word whole, the short one keeps it. This is the 1280 pin of the whole state
        // word: `MAIN` (3h 1m) fits whole beside its attention words (221 of the line's 223 px), with its middot drawn and
        // painted. The stress row cannot stand for it: it does not fit whole at Refined's desk (the column is 185 px), and
        // at Instrument's it fits only while its stall reads "3h" (a line of 216 px); the minute after, at "3h 1m", it drops
        // (the busy case below measures that), so the pin of a state word that fits whole at 1280 is this row's.
        expect(drawn[MAIN_LONG.name!]!.state, `${MAIN_LONG.name} (${drawn[MAIN_LONG.name!]!.text}): the state word drops`).toBe('none');
        expect(drawn[MAIN.name!]!.state, `${MAIN.name} (${drawn[MAIN.name!]!.text}): the state word fits`).toBe('whole');
        expectDotDrawn(drawn[MAIN.name!]!, `${MAIN.name} (${drawn[MAIN.name!]!.text})`);
        await withTextSpacing(page);
        await measure('under text spacing');
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

// Wave 276 (D): the state word's middot is drawn in the marker's mono font, as it was when it was the marker's own
// `::before`, so the state word and the attention words stand a mono dot's room apart (the UI font's dot left 10.0 px as
// drawn and 11.5 under text spacing; the mono dot's room is 15.0 as drawn and 16.5 under text spacing (measured)). Where
// the line has room, at 390 and 768. At 390 under text spacing the state word no longer fits (Instrument drops it now, as
// Refined did before): the recorded, accepted behaviour, so that pass pins only that it is dropped whole, never cut, and
// the attention words are never cut.
describe('the state word\'s middot has the marker\'s own room', () => {
  for (const skin of SKINS) {
    for (const theme of THEMES) {
      for (const width of [390, 768]) {
        it(`${skin}, ${theme}, ${width}px`, async () => {
          const { ctx, page, errors } = await openSidebar({ skin, theme, width });
          try {
            const drawn = await measureStatus(page, 'a-long-session-title');
            expect(drawn, 'as drawn: the stress row\'s status line is drawn').not.toBeNull();
            expect(drawn!.state, `as drawn: the state word "${drawn!.stateWord}" with room to spare`).toBe('whole');
            // Soft, so a red run reports both figures (as drawn and under text spacing).
            expect.soft(drawn!.wordGap, `as drawn: the state word's text to the attention words' text (${drawn!.text})`)
              .toBeGreaterThanOrEqual(12.5);
            if (width === 390) {
              await withTextSpacing(page);
              const spaced = await measureStatus(page, 'a-long-session-title');
              expect(spaced, 'under text spacing: the stress row\'s status line is drawn').not.toBeNull();
              expect(spaced!.state, `under text spacing: the state word "${spaced!.stateWord}" is whole or dropped, never cut (${spaced!.text})`)
                .not.toBe('cut');
              expect(spaced!.markerCut, `under text spacing: the attention words are cut (${spaced!.text})`).toBe(false);
            }
            if (width === 768) {
              await withTextSpacing(page);
              const spaced = await measureStatus(page, 'a-long-session-title');
              expect(spaced!.state, `under text spacing: the state word "${spaced!.stateWord}"`).toBe('whole');
              expect.soft(spaced!.wordGap, `under text spacing: the state word's text to the attention words' text (${spaced!.text})`)
                .toBeGreaterThanOrEqual(14);
            }
            expect(errors).toEqual([]);
          } finally {
            await ctx.close();
          }
        });
      }
    }
  }
});

// A busy fleet (the coordinator's ruling on ask 965): New project is its icon at a desk and the top fills two lines where
// it can; a busy fleet may wrap, so its line count is RECORDED (in the figures file, `<view>-busy`), not capped. What
// holds at every width: the count's, the runs door's and the chips' words are never cut, nothing is drawn over anything,
// and the page never scrolls sideways.
// Fix round 1 (review of the wave): the busy fixture's stall reads "3h 1m", so its status line is the longest the review
// measured, at 320 and 1280 too (F1: the state word whole or dropped whole); and the bucket chips that share the chooser's
// line keep their own height (F2).
describe('a busy fleet: the top wraps where it must, never cutting or overlapping', () => {
  for (const view of SKINS.flatMap((skin) => [320, 390, 1280].map((width) => ({ skin, theme: PHOSPHOR, width })))) {
    it(named(view), async () => {
      const { ctx, page, errors } = await openSidebar(view, busyFixture());
      try {
        await page.waitForSelector('#fleet .fleet-runs-row, #fleet .ins-head-row', { timeout: 20_000 });
        // F7: the runs frame must arrive, or the case would measure a quiet fleet's short runs words. Instrument's desk
        // draws no runs line, so there is nothing to wait for there.
        if (!(view.skin === INSTRUMENT && view.width >= DESK_PX)) {
          await page.waitForFunction(() => /2 active/.test(document.querySelector('#fleet')?.textContent ?? ''), null, { timeout: 20_000 });
        }
        const views: { m: SidebarFigures; mode: string }[] = [];
        const m = await measureSidebar(page);
        await keep(page, view, m, '-busy');
        views.push({ m, mode: 'as opened' });
        if (view.skin === INSTRUMENT && view.width >= DESK_PX) {
          await projectMode(page);
          const p = await measureSidebar(page);
          await keep(page, view, p, '-busy-project');
          views.push({ m: p, mode: 'project mode' });
        }
        for (const { m: f, mode } of views) {
          expect(f.topCut, `${mode}: words cut in the column's top`).toEqual([]);
          expect(f.topOverlaps, `${mode}: the column's top draws boxes over each other: ${JSON.stringify(f.top)}`).toEqual([]);
          expect(f.pageOverflowX, `${mode}: the page scrolls sideways`).toBe(false);
          expect(f.selects, `${mode}: raw <select> elements in the fleet column`).toBe(0);
          // F1 at the review's longer stall: the marker reads "stalled 3h 1m", drawn whole, and the state word is drawn
          // whole or not at all.
          expect(f.status?.title ?? '', `${mode}: the status line's title`).toMatch(/stalled 3h 1m$/);
          expect(f.status?.markerCut, `${mode}: the attention words are cut`).toBe(false);
          expect(f.status?.state, `${mode}: the state word "${f.status?.stateWord}" is drawn ${f.status?.state}`).not.toBe('cut');
          if (view.width === 390) {
            expect(f.status?.state, `${mode}: the state word with room to spare`).toBe('whole');
            expectDotDrawn(f.status!, mode);
          }
          if (view.skin === INSTRUMENT && view.width >= DESK_PX && mode === 'as opened') expectFlushRight(f.status!, mode);
          expectClipMargin(f.status!, mode);
          // F2: every chip keeps its own height, the ones beside the chooser included. Wave 276 (F): at least one chip is
          // drawn where the bar is (Refined in every view, Instrument's desk Project mode), and none is taller than 24 px
          // (20 measured; the stretched chips were 32 and 44), so a view that lost its chips cannot pass.
          if (view.skin === REFINED || mode === 'project mode') {
            expect(f.chips.length, `${mode}: the bucket chips are drawn`).toBeGreaterThanOrEqual(1);
            for (const chip of f.chips) expect(chip.height, `${mode}: the chip "${chip.text}" height: ${JSON.stringify(f.chips)}`).toBeLessThanOrEqual(24);
          }
          const heights = f.chips.map((c) => c.height);
          if (heights.length > 0) {
            expect(Math.max(...heights) - Math.min(...heights), `${mode}: the bucket chips' heights: ${JSON.stringify(f.chips)}`)
              .toBeLessThanOrEqual(1);
          }
        }
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

describe('the class chooser keeps its keyboard and its screen-reader story', () => {
  for (const view of SKINS.flatMap((skin) => [390, 1280].map((width) => ({ skin, theme: PHOSPHOR, width })))) {
    it(`opens, offers the same six choices, picks by keyboard and gives focus back (${named(view)})`, async () => {
      const { ctx, page, errors } = await openSidebar(view);
      try {
        if (view.skin === INSTRUMENT && view.width >= DESK_PX) await projectMode(page);
        const trigger = page.locator('#fleet button[aria-label^="Class"]');
        expect(await trigger.getAttribute('aria-label')).toBe('Class: Automatic');
        await trigger.focus();
        await page.keyboard.press('Enter');
        const group = page.getByRole('radiogroup', { name: 'Class' }).or(page.getByRole('group', { name: 'Class' }));
        await group.waitFor({ timeout: 5_000 });
        const radios = group.getByRole('radio');
        expect(await radios.evaluateAll((rs) => rs.map((r) => (r.closest('label')?.textContent ?? '').trim())))
          .toEqual(['Automatic', 'Default', 'Fable', 'Opus', 'Sonnet', 'Haiku']);
        // Focus lands on the chosen one; an arrow moves the choice, as the select's did.
        expect(await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.value)).toBe('');
        await page.keyboard.press('ArrowDown');
        await expect.poll(() => trigger.getAttribute('aria-label')).toBe('Class: Default');
        // Read in `@radix-ui/react-focus-scope` 1.3.1's source, not measured here: its unmount restores focus to the trigger
        // in a `setTimeout`. Either way each close waits for that restore before the next step, because a restore landing
        // late would steal focus from the next opening (fix round 2).
        const focusBackOnTrigger = (message: string): Promise<void> =>
          expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName),
            { timeout: 3_000, message }).toBe('Class: Default');
        await page.keyboard.press('Escape');
        await group.waitFor({ state: 'detached', timeout: 5_000 });
        await focusBackOnTrigger('Escape gives focus back to the trigger');
        // Fix round 1, F3: it opens on the choice in force, not on the first radio (which the library would focus): with
        // Default in force, Enter and Space each open it with focus on Default.
        const focusedChoice = (): Promise<string> =>
          page.evaluate(() => (document.activeElement?.closest('label')?.textContent ?? document.activeElement?.tagName ?? '').trim());
        for (const key of ['Enter', 'Space']) {
          await trigger.focus();
          await page.keyboard.press(key);
          await group.waitFor({ timeout: 5_000 });
          await expect.poll(focusedChoice, { timeout: 3_000, message: `${key} opens it on the choice in force` }).toBe('Default');
          await page.keyboard.press('Escape');
          await group.waitFor({ state: 'detached', timeout: 5_000 });
          await focusBackOnTrigger(`Escape after ${key} gives focus back to the trigger`);
        }
        // Fix round 1, F4: the panel is named "Class", and Tab leaves it as Tab left the select. Where the select's Tab
        // went is where the browser's own Tab from the closed trigger goes; Shift+Tab goes back to the trigger.
        const activeWord = (): Promise<string> =>
          page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName ?? '');
        await trigger.focus();
        await page.keyboard.press('Tab');
        await page.evaluate(() => document.activeElement?.setAttribute('data-after-trigger', ''));
        const afterTriggerWord = await activeWord();
        await trigger.focus();
        await page.keyboard.press('Enter');
        await group.waitFor({ timeout: 5_000 });
        // Wave 276, E: the panel is named by its trigger, so a reader hears the choice before the set's "Class".
        expect(await page.getByRole('dialog', { name: 'Class: Default' }).count(), 'the panel named by its trigger').toBe(1);
        await page.keyboard.press('Tab');
        await group.waitFor({ state: 'detached', timeout: 5_000 });
        await expect.poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-after-trigger') ?? false),
          { timeout: 3_000, message: 'Tab out of the panel moves on to the control after the trigger' }).toBe(true);
        await trigger.focus();
        await page.keyboard.press('Enter');
        await group.waitFor({ timeout: 5_000 });
        await page.keyboard.press('Shift+Tab');
        await group.waitFor({ state: 'detached', timeout: 5_000 });
        await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName),
          { timeout: 3_000, message: 'Shift+Tab out of the panel goes back to the trigger' }).toBe('Class: Default');
        // Wave 276, E: Tab and Shift+Tab leave the panel without visiting a choice. A recorder on every focus, started once
        // the panel is open on the choice in force, holds each element that took focus on the way out: no radio among them.
        const focusLog = async (): Promise<string[]> => page.evaluate(() => (window as unknown as { __focusLog: string[] }).__focusLog);
        const startRecorder = (): Promise<void> => page.evaluate(() => {
          const log: string[] = [];
          (window as unknown as { __focusLog: string[] }).__focusLog = log;
          document.addEventListener('focusin', (e) => {
            const el = e.target as HTMLElement;
            const label = el.closest('label')?.textContent?.trim();
            log.push(el instanceof HTMLInputElement && el.type === 'radio' ? `radio:${label ?? ''}` : el.getAttribute('aria-label') ?? el.tagName);
          }, true);
        });
        // Shift+Tab with Automatic (the first choice) in force: Default's open panel steps back one with ArrowUp.
        await trigger.focus();
        await page.keyboard.press('Enter');
        await group.waitFor({ timeout: 5_000 });
        await page.keyboard.press('ArrowUp');
        await expect.poll(() => trigger.getAttribute('aria-label')).toBe('Class: Automatic');
        expect(await page.getByRole('dialog', { name: 'Class: Automatic' }).count(), 'the panel named by its trigger, Automatic').toBe(1);
        await startRecorder();
        await page.keyboard.press('Shift+Tab');
        await group.waitFor({ state: 'detached', timeout: 5_000 });
        await expect.poll(activeWord, { timeout: 3_000, message: 'Shift+Tab from the first choice ends on the trigger' }).toBe('Class: Automatic');
        const afterShiftTab = await focusLog();
        // The recorder saw the way out (the trigger took focus), so an empty log cannot pass the "no choice" check below.
        expect(afterShiftTab, 'the recorder logged where Shift+Tab landed').toContain('Class: Automatic');
        expect(afterShiftTab.filter((t) => t.startsWith('radio:')), 'Shift+Tab visits no choice').toEqual([]);
        // Tab with Haiku (the last choice) in force, reached whatever is in force when the panel opens: a native radio group
        // answers no End key (measured: End left Automatic in force), so the last choice takes focus and Space picks it.
        await trigger.focus();
        await page.keyboard.press('Enter');
        await group.waitFor({ timeout: 5_000 });
        await radios.last().focus();
        await page.keyboard.press('Space');
        await expect.poll(() => trigger.getAttribute('aria-label')).toBe('Class: Haiku');
        await startRecorder();
        await page.keyboard.press('Tab');
        await group.waitFor({ state: 'detached', timeout: 5_000 });
        await expect.poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-after-trigger') ?? false),
          { timeout: 3_000, message: 'Tab from the last choice moves on to the control after the trigger' }).toBe(true);
        const afterTab = await focusLog();
        expect(afterTab, 'the recorder logged where Tab landed').toContain(afterTriggerWord);
        expect(afterTab.filter((t) => t.startsWith('radio:')), 'Tab visits no choice').toEqual([]);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});
