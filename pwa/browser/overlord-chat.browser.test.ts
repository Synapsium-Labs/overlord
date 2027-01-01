// The Overlord chat in a real Chrome over the production build (Overlord W1, the chat, Task 4; plan Global Constraints, "Phone
// first"). The chat is part 7 of the Overlord's place, drawn under `overlord-v1` for a bound Overlord, so every fixture names the
// word on `/health`, the designation, the ladder, the readiness word and the restore guard, then the chat's thread (two
// generations, a long message, one off the record and cut, settled ticks and a server line) and the bound session's backlog
// (an answer and a turn typed in the pane).
//
// At 360, 390, 1280 and 1920 px, in both skins and in the light and the dark palette (the dark palette's id is `PHOSPHOR`; each
// case asserts the theme the page stamped, so a name the app does not keep can never pass as dark):
// - nothing scrolls sideways, and the page throws nothing;
// - the composer and the off-the-record toggle are inside the viewport at 360 and 390;
// - the ticks and the server line stay inside their bubble's column: none ends past the part's right edge;
// - a pane turn is visibly not an operator bubble: another left edge, no bubble ground, its label drawn;
// - a refused send leaves the text in the box;
// - a long thread scrolls inside the part, never the page;
// - (PR B) the thread has more than one page: the newest page names an `older` cursor, so "Show older" is drawn above the oldest
//   row; the newest page holds the Overlord's recorded replies, one with its "I handled this elsewhere" control, one off the
//   record and cut, one with no response row (no control); each stays inside the part's column, and pressing "Show older" reads
//   the second page by its cursor and draws it above, with no sideways scroll, and the control gone;
// - (PR B) pressing "I handled this elsewhere" says it was handled; a reply on screen for a second posts its one `opened` receipt, and a reply with no response row posts none.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/overlord-chat.browser.test.ts )`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@overlord/ui';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type DistServer } from './app';
import { fleetSession } from '../test/fleetFixture';

const NOW = Date.now();
const SID = 'lane-a-overlord';
const LONG = `${'A message long enough to wrap several times on a phone, with a long word '.repeat(4)}supercalifragilisticexpialidociousandthensome.`;

const ROW = {
  bound: { sessionId: SID, generation: 'g1' }, pending: null, term: 1, designatedTerm: 1, model: 'opus',
  accountPools: { pools: ['pool-a'], untagged: false }, pastIds: [], actor: 'operator', lastAttempt: null, stopsOwed: [],
};
const message = (id: number, at: number, over: Record<string, unknown> = {}) => {
  const row = {
    id, at, term: 1, state: 'settled', text: `fixture message ${id}`, cut: false, sha256: 'a'.repeat(64),
    queuedAt: at, deliveredAt: at, pickedUpAt: at, settledAt: at, settledBy: 'acknowledge', spentAt: null, offRecord: false, ...over,
  };
  const settled = row.state === 'settled';
  return {
    kind: 'message', row,
    ticks: { lit: { recorded: true, delivery: true, 'picked-up': settled, settled }, delivery: 'delivered', settledBy: settled ? 'acknowledge' : null, unknown: false },
  };
};
/** A recorded reply of the Overlord (PR B) with the response row the handled control marks (`row`), or none. */
const replyEntry = (id: number, at: number, over: Record<string, unknown> = {}, response: unknown = { kind: 'row', id: id * 10, handledAt: null }) => ({
  kind: 'reply',
  row: {
    id, at, turnAt: at, term: 1, entryUuid: `e0e0e0e0-0000-4000-8000-${String(id).padStart(12, '0')}`, text: `fixture reply ${id}`, cut: false,
    sha256: 'b'.repeat(64), inReplyTo: null, offRecord: false, ...over,
  },
  response,
});
/** The newest message id of the older page's `before` cursor: the newest page's messages are numbered from here up. */
const FIRST_NEWEST = 11;
/** The newest page: `n` messages (ids from `FIRST_NEWEST`), the last two long, the Overlord's replies among them (a long one with its
 *  handled control, one off the record and cut with no response row), one server line under the newest message, and the cursor of
 *  the older page. The generations' dividers are on the older page: the server sends a divider only where its page reaches. */
function threadOf(n: number): unknown {
  const entries: unknown[] = [];
  for (let i = 1; i <= n; i += 1) {
    const last = i === n;
    const id = FIRST_NEWEST - 1 + i;
    const at = NOW - 3_000_000 + i * 1_000;
    entries.push(message(id, at, last ? { text: LONG, offRecord: true, cut: true, state: 'queued', pickedUpAt: null, settledAt: null, settledBy: null } : i === n - 1 ? { text: LONG } : {}));
    if (i === n - 1) entries.push(replyEntry(101, at + 100, { text: `${LONG} A reply as long as the message, with its handled control under it.` }));
  }
  entries.push({ kind: 'server-line', messageId: FIRST_NEWEST - 1 + n, text: 'Recorded. The Overlord is renewing, and will read it when the new conversation starts.', word: 'renewing' });
  entries.push(replyEntry(102, NOW - 2_000, { text: 'A short reply, off the record and cut.', offRecord: true, cut: true }, { kind: 'no-row' }));
  return {
    v: 1, designation: 'designated', sessionId: SID, term: 1, entries,
    messages: { kind: 'read', value: { more: true } }, generations: { kind: 'read', value: { count: 2 } }, readiness: { kind: 'read', value: { oldest: null } },
    replies: { kind: 'read', value: { more: true } }, older: { before: FIRST_NEWEST, replyBefore: 101 },
  };
}
/** A thread whose one reply (101, with a response row) is followed by twelve long messages, so a thread pinned to its foot never
 *  shows it at load (review 4725 F2's receipt pin). */
function threadWithBuriedReply(): unknown {
  const entries: unknown[] = [message(FIRST_NEWEST, NOW - 3_000_000), replyEntry(101, NOW - 2_999_000)];
  for (let i = 1; i <= 12; i += 1) entries.push(message(FIRST_NEWEST + i, NOW - 2_990_000 + i * 1_000, { text: LONG }));
  return {
    v: 1, designation: 'designated', sessionId: SID, term: 1, entries,
    messages: { kind: 'read', value: { more: false } }, generations: { kind: 'read', value: { count: 1 } }, readiness: { kind: 'read', value: { oldest: null } },
    replies: { kind: 'read', value: { more: false } }, older: null,
  };
}
/** A thread ending in one reply (101, with a response row) many times taller than a short thread (review 4741 F3's receipt pin). */
function threadWithTallReply(): unknown {
  const entries: unknown[] = [message(FIRST_NEWEST, NOW - 3_000_000), message(FIRST_NEWEST + 1, NOW - 2_999_000, { text: LONG }),
    replyEntry(101, NOW - 2_998_000, { text: Array.from({ length: 16 }, () => LONG).join('\n\n') })];
  return {
    v: 1, designation: 'designated', sessionId: SID, term: 1, entries,
    messages: { kind: 'read', value: { more: false } }, generations: { kind: 'read', value: { count: 1 } }, readiness: { kind: 'read', value: { oldest: null } },
    replies: { kind: 'read', value: { more: false } }, older: null,
  };
}
const OLDER_MESSAGE = 'an older message, from before the newest page';
const OLDER_REPLY = 'an older reply of the Overlord, already handled';
/** The second page, read by the cursor above: both generations' dividers, an older message and an older (handled) reply; nothing older. */
function olderPageOf(): unknown {
  const at = NOW - 7_000_000;
  return {
    v: 1, designation: 'designated', sessionId: SID, term: 1,
    entries: [
      { kind: 'divider', gen: { term: 1, n: 1 }, at: NOW - 7_200_000, current: false, newTerm: false, earlier: 'not-pageable' },
      message(1, at, { text: OLDER_MESSAGE }),
      replyEntry(80, at + 1_000, { text: OLDER_REPLY }, { kind: 'row', id: 800, handledAt: NOW - 6_000_000 }),
      { kind: 'divider', gen: { term: 1, n: 2 }, at: NOW - 3_600_000, current: true, newTerm: false, earlier: 'not-pageable' },
    ],
    messages: { kind: 'read', value: { more: false } }, generations: { kind: 'read', value: { count: 2 } }, readiness: { kind: 'read', value: { oldest: null } },
    replies: { kind: 'read', value: { more: false } }, older: null,
  };
}
const ts = (s: number): string => new Date(NOW - 3_000_000 + s * 1000).toISOString();

function fixtureFor(messages: number): AppFixture {
  return {
    fleetFrames: [{ type: 'fleet', sessions: [fleetSession({ id: SID, project: 'overlord', bucket: 'idle' })] }],
    socketFrames: {
      [`/ws/session/${SID}`]: [{
        type: 'backlog', uuid: 'conv-1', offset: 2, file: 'f', missing: false,
        events: [
          { kind: 'assistant', uuid: 'a1', ts: ts(2), text: 'An answer from the Overlord, drawn by the session view\'s own row.' },
          { kind: 'user', uuid: 'u1', ts: ts(3), text: 'typed by someone at the terminal, not from the console' },
        ],
      }],
    },
    api: {
      '/health': { ok: true, build: null, caps: ['overlord-v1'] },
      '/api/overlord/designation': { ok: true, designation: ROW },
      '/api/overlord/ladder': {
        ok: true, operatorRung: 'chat', operatorRungSource: 'set', effectiveRung: 'chat', binding: [], latches: [], conditions: [], readBy: [], lastChange: null,
        rungs: [{ rung: 'off', available: true, needs: null }, { rung: 'chat', available: true, needs: null }],
      },
      '/api/overlord/readiness': { word: 'ready', since: NOW - 1_800_000, why: null, until: null, questionsGo: 'operator', restartable: false, strandCause: null },
      '/api/overlord/restore': { ok: true, authority: { kind: 'coherent' } },
      '/api/overlord/chat': threadOf(messages),
      [`/api/sessions/${SID}/prompt`]: { ok: true, messageId: 99, cut: false, replay: false, offRecord: false },
    },
  };
}

const SKINS = [REFINED, INSTRUMENT] as const;
const WIDTHS = [360, 390, 1280, 1920] as const;
/** The light palette and the dark one, by the ids the app keeps (`@overlord/ui`'s `THEMES`): `PHOSPHOR` is the dark palette. */
const PALETTES = ['light', PHOSPHOR] as const;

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

async function open(skin: string, theme: string, width: number, messages = 4, height?: number, thread?: unknown) {
  const base = fixtureFor(messages);
  const opened = await openApp(browser!, { skin, theme, width },
    thread === undefined ? base : { ...base, api: { ...base.api, '/api/overlord/chat': thread } });
  // A shorter screen, set before the page loads, for a case that needs the chat below the fold: since Overlord wave 299 the place
  // draws the chat first, on the first screen of a desk.
  if (height !== undefined) await opened.page.setViewportSize({ width, height });
  // The second page is read by its cursor (`?before=&replyBefore=`): the fixture's `/api` is keyed by pathname alone, so the
  // cursor's reads are answered here, ahead of it (the newest handler wins). Every POST the page makes is kept, for the receipts.
  const older: string[] = [];
  const posts: { url: string; body: string }[] = [];
  await opened.ctx.route((url) => url.pathname === '/api/overlord/chat' && url.searchParams.has('before'), async (route) => {
    older.push(new URL(route.request().url()).search);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(olderPageOf()) });
  });
  await opened.ctx.route('**/api/responses/*/handled', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 1010, handledAt: NOW, changed: true }),
  }));
  opened.page.on('request', (r) => { if (r.method() === 'POST') posts.push({ url: r.url(), body: r.postData() ?? '' }); });
  await opened.page.goto(server!.origin + '/overlord');
  await opened.page.waitForSelector('.oc-chat .oc-msg', { timeout: 20_000 });
  await opened.page.waitForSelector('.oc-chat .oc-pane-turn', { timeout: 20_000 });
  await opened.page.waitForSelector('.oc-chat .oc-reply', { timeout: 20_000 });
  await opened.page.evaluate(async () => { await document.fonts.ready; });
  await opened.page.waitForTimeout(250); // the first paint's transitions settle
  return { ...opened, older, posts };
}

/** What the page measures, in the page. */
const measure = (phosphor: string) => {
  const box = (el: Element | null) => (el === null ? null : el.getBoundingClientRect().toJSON() as { left: number; right: number; top: number; bottom: number; width: number });
  const chat = document.querySelector('.oc-chat')!;
  const thread = document.querySelector<HTMLElement>('.oc-chat .oc-thread')!;
  const bubbles = [...chat.querySelectorAll('.oc-msg')];
  const pane = chat.querySelector('.oc-pane-turn');
  const paneBg = pane === null ? '' : getComputedStyle(pane).backgroundColor;
  const replies = [...chat.querySelectorAll('.oc-reply')];
  const replyBg = replies[0] === undefined ? '' : getComputedStyle(replies[0]).backgroundColor;
  const handled = [...chat.querySelectorAll('.oc-reply button')];
  return {
    theme: document.documentElement.getAttribute('data-theme') ?? phosphor,
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    vw: document.documentElement.clientWidth, vh: window.innerHeight,
    chat: box(chat)!,
    bubbleRights: bubbles.map((b) => box(b)!.right),
    inner: [...chat.querySelectorAll('.oc-ticks, .oc-server-line, .oc-msg-marks, .oc-msg-text, .oc-reply-text, .oc-reply-marks, .oc-older')].map((e) => box(e)!.right),
    replyCount: replies.length,
    replyRights: replies.map((r) => box(r)!.right),
    replyLefts: replies.map((r) => box(r)!.left),
    replyGroundIsClear: /rgba\(.*,\s*0\)$|transparent/.test(replyBg),
    replyMarks: [...chat.querySelectorAll('.oc-reply .oc-mark')].map((e) => e.textContent ?? ''),
    handledButtons: handled.map((b) => ({ name: b.textContent?.trim() ?? '', box: box(b)! })),
    olderButton: box(chat.querySelector('.oc-older button')),
    pane: box(pane), paneLabel: pane?.querySelector('figcaption')?.textContent ?? null,
    paneGroundIsClear: /rgba\(.*,\s*0\)$|transparent/.test(paneBg),
    bubbleLeft: bubbles.length === 0 ? null : box(bubbles[0]!)!.left,
    composer: box(document.querySelector('.oc-chat .composer-input')),
    toggle: box([...chat.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Off the record') ?? null),
    threadScrolls: thread.scrollHeight > thread.clientHeight + 1, threadOverflowY: getComputedStyle(thread).overflowY,
    pageScrolls: document.documentElement.scrollHeight > window.innerHeight + 1,
  };
};

async function check(page: Page, theme: string, width: number, errors: readonly unknown[], olderOffered = true): Promise<ReturnType<typeof measure>> {
  const m = await page.evaluate(measure, PHOSPHOR);
  expect(m.theme, 'the palette the page stamped is the one asked for').toBe(theme);
  expect(m.sideways, 'sideways scroll').toBe(0);
  expect(m.chat.right, 'the part ends inside the page').toBeLessThanOrEqual(m.vw + 0.5);
  for (const r of m.inner) expect(r, 'a tick row, mark, text or server line ends inside the part').toBeLessThanOrEqual(m.chat.right + 0.5);
  for (const r of m.bubbleRights) expect(r, 'a bubble ends inside the part').toBeLessThanOrEqual(m.chat.right + 0.5);
  expect(m.pane, 'the pane turn is drawn').not.toBeNull();
  expect(m.paneLabel).toBe("Typed in The Overlord's pane, not from the console");
  expect(m.paneGroundIsClear, 'a pane turn has no bubble ground').toBe(true);
  expect(m.pane!.left, 'a pane turn is set left, an operator bubble right').toBeLessThan(m.bubbleLeft!);
  // The Overlord's replies (PR B): drawn, inside the part's column and set left, with no bubble ground; the handled control only
  // on the reply with a response row, inside the column too; "Show older" while an older page is on record.
  expect(m.replyCount, 'the replies are drawn').toBeGreaterThan(0);
  for (const r of m.replyRights) expect(r, 'a reply ends inside the part').toBeLessThanOrEqual(m.chat.right + 0.5);
  for (const l of m.replyLefts) expect(l, 'a reply starts inside the part').toBeGreaterThanOrEqual(m.chat.left - 0.5);
  expect(m.replyGroundIsClear, 'a reply is not a bubble: no ground').toBe(true);
  expect(m.replyMarks, 'the off-the-record reply says so, and that it was cut').toEqual(expect.arrayContaining(['off the record', 'cut to fit']));
  for (const b of m.handledButtons) {
    expect(b.name, 'a button in a reply is the handled control').toBe('I handled this elsewhere');
    expect(b.box.right, 'the handled control ends inside the part').toBeLessThanOrEqual(m.chat.right + 0.5);
    expect(b.box.left, 'and starts inside it').toBeGreaterThanOrEqual(m.chat.left - 0.5);
    expect(b.box.right, 'and inside the viewport').toBeLessThanOrEqual(m.vw + 0.5);
  }
  if (olderOffered) {
    expect(m.olderButton, 'Show older is drawn while an older page is on record').not.toBeNull();
    expect(m.olderButton!.right, 'Show older ends inside the part').toBeLessThanOrEqual(m.chat.right + 0.5);
    expect(m.olderButton!.left, 'and starts inside it').toBeGreaterThanOrEqual(m.chat.left - 0.5);
  } else {
    expect(m.olderButton, 'no older page: no control').toBeNull();
  }
  if (width < 900) {
    for (const [name, b] of [['the composer', m.composer], ['the toggle', m.toggle]] as const) {
      expect(b, `${name} is drawn`).not.toBeNull();
      expect(b!.right, `${name} ends inside the viewport`).toBeLessThanOrEqual(m.vw + 0.5);
      expect(b!.left, `${name} starts inside the viewport`).toBeGreaterThanOrEqual(0);
    }
  }
  expect(errors).toEqual([]);
  return m;
}

describe.each(SKINS)('the Overlord chat in %s', (skin) => {
  for (const theme of PALETTES) {
    for (const width of WIDTHS) {
      it(`at ${width} (${theme}): no sideways scroll, the ticks and the line inside their column, a pane turn not a bubble, the composer in reach`, async () => {
        const { ctx, page, errors } = await open(skin, theme, width);
        try {
          const shots = process.env['CCRC_SHOTS'];
          if (shots !== undefined && shots !== '') await page.screenshot({ path: `${shots}/overlord-chat-${skin}-${theme}-${width}.png`, fullPage: true });
          await check(page, theme, width, errors);
        } finally {
          await ctx.close();
        }
      }, 60_000);

      it(`at ${width} (${theme}): Show older reads the second page by its cursor and draws it above, with no sideways scroll; the handled control says handled`, async () => {
        const { ctx, page, errors, older } = await open(skin, theme, width);
        try {
          const first = await page.evaluate(measure, PHOSPHOR);
          expect(first.handledButtons, 'one reply has a response row not yet handled: one control').toHaveLength(1);
          await page.locator('.oc-chat .oc-older button').click();
          await page.getByText(OLDER_MESSAGE).waitFor({ timeout: 20_000 });
          expect(older, 'one read by the cursor the thread named').toEqual([`?before=${FIRST_NEWEST}&replyBefore=101`]);
          const after = await check(page, theme, width, errors, false);
          expect(after.handledButtons.length, 'the older reply was handled already: no control of its own').toBe(1);
          const order = await page.evaluate((words) => {
            const text = document.querySelector('.oc-chat .oc-thread')!.textContent ?? '';
            return words.map((w) => text.indexOf(w));
          }, ['generation 1', OLDER_MESSAGE, OLDER_REPLY, 'generation 2', 'fixture message 11']);
          expect(order.every((i, k) => i >= 0 && (k === 0 || i > order[k - 1]!)), `the older page sits above the newest: ${JSON.stringify(order)}`).toBe(true);
          await page.locator('.oc-chat .oc-reply button').click();
          await page.locator('.oc-chat .oc-reply button').waitFor({ state: 'detached', timeout: 20_000 });
          await page.locator('.oc-chat .oc-reply[aria-label="Overlord reply 101"] .oc-handled').waitFor({ timeout: 20_000 });
          const done = await check(page, theme, width, errors, false);
          expect(done.handledButtons, 'handled: the control is gone').toHaveLength(0);
        } finally {
          await ctx.close();
        }
      }, 60_000);

      it(`at ${width} (${theme}): a refused send leaves the text in the box`, async () => {
        const { ctx, page, errors } = await open(skin, theme, width);
        try {
          await ctx.route(`**/api/sessions/${SID}/prompt`, (route) => route.fulfill({
            status: 503, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'renewing' }),
          }));
          await page.fill('.oc-chat .composer-input', 'keep these words');
          await page.click('.oc-chat [aria-label="Send"]');
          await page.waitForSelector('.oc-chat .oc-notice', { timeout: 20_000 });
          expect(await page.inputValue('.oc-chat .composer-input')).toBe('keep these words');
          await check(page, theme, width, errors);
        } finally {
          await ctx.close();
        }
      }, 60_000);
    }
  }
});

describe('a reply on screen posts its opened receipt', () => {
  it('a reply seen for a second posts one receipt for { kind: reply, id }, once; none for a reply with no response row, nor one not on screen', async () => {
    // A screen too short to reach the chat (wave 299 draws the chat first, under the place's header and its lines).
    const { ctx, page, errors, posts } = await open('refined', 'light', 1280, 4, 240);
    try {
      const receipts = (): string[] => posts.filter((p) => p.url.endsWith('/api/responses/receipts')).map((p) => p.body);
      // The part sits below the fold of the Overlord's place: nothing is on screen, so nothing is posted, until it is scrolled to.
      // Off screen: outside the viewport, or outside the thread's own scroller, which clips what it has scrolled past.
      const shown = await page.evaluate(() => {
        const t = document.querySelector('.oc-chat .oc-thread')!.getBoundingClientRect();
        const top = Math.max(0, t.top); const bottom = Math.min(window.innerHeight, t.bottom);
        return [...document.querySelectorAll('.oc-chat .oc-reply')].map((r) => r.getBoundingClientRect())
          .filter((b) => b.bottom > top && b.top < bottom).length;
      });
      expect(shown, 'no reply is on screen').toBe(0);
      await page.waitForTimeout(1_500);
      expect(receipts(), 'a reply below the fold is not seen: nothing posted').toEqual([]);
      // Reply 101 has a response row; reply 102, at the foot, has none, so the server could attach its receipt to nothing and the
      // console never watches it (review 4173 F11).
      await page.locator('.oc-chat .oc-reply').first().scrollIntoViewIfNeeded();
      const deadline = Date.now() + 20_000;
      while (!receipts().some((b) => b.includes('"id":101')) && Date.now() < deadline) await page.waitForTimeout(250);
      expect(receipts().some((b) => b.includes('"id":101')), 'the reply with a response row was seen for a second').toBe(true);
      await page.locator('.oc-chat .oc-reply').last().scrollIntoViewIfNeeded();
      await page.waitForTimeout(2_500);
      const bodies = receipts();
      const refs = bodies.flatMap((b) => (JSON.parse(b) as { receipts: { ref: { kind: string; id: number }; receipt: string; from: { source: string } }[] }).receipts);
      expect(refs.every((r) => r.ref.kind === 'reply' && r.receipt === 'opened' && r.from.source === 'console'), JSON.stringify(refs)).toBe(true);
      expect(refs.filter((r) => r.ref.id === 101), 'once').toHaveLength(1);
      expect(refs.some((r) => r.ref.id === 102), 'the reply with no response row, seen for over two seconds: none').toBe(false);
      expect(refs.some((r) => r.ref.id === 80), 'the older page is not drawn, so none for its reply').toBe(false);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);
});

// Review 4725 F2: on the place the chat is sized to the first screen and its thread scrolls inside it. A reply the thread has
// scrolled past is inside the window's bounds but clipped by the thread, so the eye cannot see it: the receipt observer, rooted on
// the viewport, still reads it as not seen, because an intersection is clipped by every scrolling ancestor. Pinned both ways.
describe('a reply clipped by the thread\'s own scroller is not seen (review 4725 F2)', () => {
  it.each([390, 1280] as const)('at %i: no receipt while the thread clips it, one once it is scrolled into view', async (width) => {
    const { ctx, page, errors, posts } = await open('refined', 'light', width, 4, undefined, threadWithBuriedReply());
    try {
      const receipts = (): string[] => posts.filter((p) => p.url.endsWith('/api/responses/receipts')).map((p) => p.body);
      // Scroll the thread so the reply sits just above the thread's top edge: inside the window, outside the thread's box.
      const placed = await page.evaluate(() => {
        const thread = document.querySelector<HTMLElement>('.oc-chat .oc-thread')!;
        const reply = document.querySelector<HTMLElement>('.oc-chat .oc-reply')!;
        thread.scrollTop += reply.getBoundingClientRect().bottom - thread.getBoundingClientRect().top + 8;
        const t = thread.getBoundingClientRect();
        const r = reply.getBoundingClientRect();
        return { inWindow: r.bottom > 0 && r.top < window.innerHeight, clipped: r.bottom <= t.top };
      });
      expect(placed.inWindow, 'the reply is inside the window\'s bounds').toBe(true);
      expect(placed.clipped, 'and wholly outside the thread\'s box').toBe(true);
      expect(receipts(), 'nothing seen at load').toEqual([]);
      await page.waitForTimeout(2_500);
      expect(receipts(), 'a reply the thread clips is not seen, however long it stays').toEqual([]);
      await page.locator('.oc-chat .oc-reply').scrollIntoViewIfNeeded();
      const deadline = Date.now() + 20_000;
      while (!receipts().some((b) => b.includes('"id":101')) && Date.now() < deadline) await page.waitForTimeout(250);
      expect(receipts().some((b) => b.includes('"id":101')), 'once in view it is seen').toBe(true);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);
});

// Review 4741 F3: a reply taller than twice its thread, read in a thread shorter than half the window, shows at most the thread's
// height of itself: under half of the reply, and under half of the window. It is seen when it fills half of the box it is read in,
// the thread, so it posts its receipt once; the clipped case above still posts none.
describe('a reply taller than twice a short thread is still seen (review 4741 F3)', () => {
  // A short phone viewport (534 px) and a short desk window (720 px), where the thread is under half of the window.
  it.each([[390, 534], [1280, 720]] as const)('at %i: it fills the thread, and posts one receipt', async (width, height) => {
    const { ctx, page, errors, posts } = await open('refined', 'light', width, 4, height, threadWithTallReply());
    try {
      // Show the body of the reply even when the short phone initially lands on its footer.
      if (width === 390) await page.locator('.oc-chat .oc-reply').first().evaluate(el => el.scrollIntoView({ block: 'center' }));
      const receipts = (): string[] => posts.filter((p) => p.url.endsWith('/api/responses/receipts')).map((p) => p.body);
      const m = await page.evaluate(() => {
        const thread = document.querySelector<HTMLElement>('.oc-chat .oc-thread')!;
        const reply = document.querySelector<HTMLElement>('.oc-chat .oc-reply')!;
        const t = thread.getBoundingClientRect();
        const r = reply.getBoundingClientRect();
        return { thread: t.height, reply: r.height, vh: window.innerHeight, filled: Math.min(t.bottom, r.bottom) - Math.max(t.top, r.top) };
      });
      expect(m.reply, 'the reply is more than twice the thread\'s height').toBeGreaterThan(2 * m.thread);
      expect(m.thread, 'the thread is shorter than half the window').toBeLessThan(m.vh / 2);
      expect(m.filled, 'the reply fills over half of the thread').toBeGreaterThan(m.thread / 2);
      const deadline = Date.now() + 20_000;
      while (!receipts().some((b) => b.includes('"id":101')) && Date.now() < deadline) await page.waitForTimeout(250);
      await page.waitForTimeout(1_500);
      const refs = receipts().flatMap((b) => (JSON.parse(b) as { receipts: { ref: { kind: string; id: number } }[] }).receipts);
      expect(refs.filter((r) => r.ref.id === 101), 'one receipt for the tall reply').toHaveLength(1);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);
});

// Review 4237 F3: the console bounds a reply's turn as the hook does (shared/operatorMessages.ts#replyTurnStart). One case for each
// shape: a user row inside the turn (its first half is not drawn twice), and a task notice opening the turn after the previous reply's
// key (the turn before's text, whose reply the page does not hold, stays drawn).
describe('a reply\'s turn, bounded as the hook bounds it (review 4237 F3)', () => {
  async function openTurn(events: readonly unknown[], reply: Record<string, unknown>) {
    const base = fixtureFor(2);
    const thread = {
      v: 1, designation: 'designated', sessionId: SID, term: 1,
      entries: [{ kind: 'divider', gen: { term: 1, n: 1 }, at: NOW - 3_600_000, current: true, newTerm: false, earlier: 'not-pageable' },
        replyEntry(8, NOW - 2_000, reply, { kind: 'no-row' })],
      messages: { kind: 'read', value: { more: false } }, generations: { kind: 'read', value: { count: 1 } }, readiness: { kind: 'read', value: { oldest: null } },
      replies: { kind: 'read', value: { more: false } }, older: null,
    };
    const fixture: AppFixture = {
      ...base,
      socketFrames: { [`/ws/session/${SID}`]: [{ type: 'backlog', uuid: 'conv-1', offset: events.length, file: 'f', missing: false, events }] },
      api: { ...base.api, '/api/overlord/chat': thread },
    };
    const opened = await openApp(browser!, { skin: 'refined', theme: 'light', width: 1280 }, fixture);
    await opened.page.goto(server!.origin + '/overlord');
    await opened.page.waitForSelector('.oc-chat .oc-reply', { timeout: 20_000 });
    await opened.page.waitForTimeout(250);
    const count = (s: string) => opened.page.evaluate((needle) => document.querySelector('.oc-chat')!.textContent!.split(needle).length - 1, s);
    return { ...opened, count };
  }

  it('a user row inside the turn does not end it: the first half is drawn once, inside the reply that holds it', async () => {
    const { ctx, count, errors } = await openTurn([
      { kind: 'assistant', uuid: 'a0', ts: ts(1), text: 'The turn before, its own reply not on this page.' },
      { kind: 'user', uuid: 'u1', ts: ts(2), text: 'go' },
      { kind: 'assistant', uuid: 'a1', ts: ts(3), text: 'FIRST-HALF of the turn.' },
      { kind: 'user', uuid: 'u2', ts: ts(4), text: 'typed while it worked' },
      { kind: 'assistant', uuid: 'a2', ts: ts(5), text: 'SECOND-HALF of the turn.' },
    ], { entryUuid: 'a2', previousEntryUuid: 'a0', text: 'FIRST-HALF of the turn.\n\nSECOND-HALF of the turn.' });
    try {
      expect(await count('FIRST-HALF'), 'drawn once, in the reply').toBe(1);
      expect(await count('SECOND-HALF')).toBe(1);
      expect(await count('The turn before'), 'the turn before stays').toBe(1);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);

  it('a task notice opens no turn: the turn before\'s text, whose reply the page does not hold, stays drawn', async () => {
    const { ctx, count, errors } = await openTurn([
      { kind: 'user', uuid: 'u1', ts: ts(1), text: 'go' },
      { kind: 'assistant', uuid: 'a1', ts: ts(2), text: 'EARLIER-TURN text, its reply not on this page.' },
      { kind: 'system', uuid: 'n1', ts: ts(3), text: '<task-notification><task-id>b1</task-id><status>completed</status><summary>done</summary></task-notification>' },
      { kind: 'assistant', uuid: 'a2', ts: ts(4), text: 'NOTICE-TURN text.' },
    ], { entryUuid: 'a2', previousEntryUuid: 'a1', text: 'NOTICE-TURN text.' });
    try {
      expect(await count('EARLIER-TURN'), 'no live text is dropped that no recorded reply holds').toBe(1);
      expect(await count('NOTICE-TURN'), 'the reply drawn once').toBe(1);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  }, 60_000);
});

describe.each(SKINS)('a long thread in %s', (skin) => {
  for (const width of [360, 1280] as const) {
    it(`at ${width}: scrolls inside the part, never sideways`, async () => {
      const { ctx, page, errors } = await open(skin, 'light', width, 60);
      try {
        const m = await check(page, 'light', width, errors);
        expect(m.threadOverflowY, 'the thread is its own scroller').toBe('auto');
        expect(m.threadScrolls, 'sixty messages overflow the thread, which scrolls').toBe(true);
      } finally {
        await ctx.close();
      }
    }, 60_000);
  }
});

// @promise OVD-S109
it('Throne Room shows one healthy status in a compact character header', async () => {
  for (const skin of SKINS) {
    const { ctx, page } = await open(skin, PHOSPHOR, 360);
    try {
      const head = page.locator('[data-throne-head]');
      await head.locator('[data-readiness-word]').waitFor();
      expect(await head.locator('[data-overlord-name]').isVisible()).toBe(true);
      expect(await head.locator('[data-throne-settings]').isVisible()).toBe(true);
      expect(await head.getByRole('button', { name: 'Pause', exact: true }).isVisible()).toBe(true);
      expect((await head.innerText()).match(/\bready\b/gi)).toHaveLength(1);
      expect(await head.evaluate(el => el.clientHeight)).toBeLessThanOrEqual(140);
    } finally { await ctx.close(); }
  }
});

// @promise OVD-S110
it('Throne Room phone input gets a full line above the privacy and send controls', async () => {
  for (const skin of SKINS) for (const width of [360, 390]) {
    const { ctx, page } = await open(skin, PHOSPHOR, width);
    try {
      const composer = page.locator('.oc-composer');
      const input = await composer.locator('textarea').boundingBox();
      const privacy = await composer.locator('[aria-pressed]').boundingBox();
      const send = await composer.locator('.send-btn').boundingBox();
      expect(input!.width).toBeGreaterThanOrEqual(width - 100);
      expect(input!.y + input!.height).toBeLessThanOrEqual(Math.min(privacy!.y, send!.y) + 1);
      expect(Math.abs(privacy!.y + privacy!.height / 2 - send!.y - send!.height / 2)).toBeLessThan(1);
      expect(await page.locator('.oc-thread').evaluate(el =>
        el.lastElementChild!.getBoundingClientRect().bottom <= document.querySelector('.oc-composer')!.getBoundingClientRect().top - 8
      )).toBe(true);
    } finally { await ctx.close(); }
  }
});

// @promise OVD-S111
it('Throne Room bounds the reading column beside reports and aligns it with the composer', async () => {
  for (const skin of SKINS) for (const width of [1920, 1440, 1280]) {
    const { ctx, page, errors } = await open(skin, PHOSPHOR, width);
    try {
      const thread = await page.locator('.oc-thread').boundingBox();
      const composer = await page.locator('.oc-composer').boundingBox();
      const reports = await page.locator('[data-throne-reports-body]').boundingBox();
      // #5712 bounds the prose inside the conversation. The scrollport and composer fill their track.
      const widths = await page.locator('.oc-thread .oc-msg, .oc-thread .oc-reply').evaluateAll(nodes =>
        nodes.map(node => node.getBoundingClientRect().width));
      expect(widths.length).toBeGreaterThan(0);
      expect(Math.max(...widths)).toBeLessThanOrEqual(840);
      expect(reports!.x - thread!.x - thread!.width).toBeLessThanOrEqual(32);
      expect(thread!.width).toBeGreaterThan(540);
      expect(thread!.x).toBeCloseTo(composer!.x, 0);
      expect(thread!.width).toBeCloseTo(composer!.width, 0);
      expect(thread!.x + thread!.width).toBeLessThan(reports!.x);
      await check(page, PHOSPHOR, width, errors);
    } finally { await ctx.close(); }
  }
});

// @promise OVD-S155, OVD-S156, OVD-S157, OVD-S158, OVD-S159, OVD-S160
it('Throne modes preserve evidence, drafts and confirmed decisions across the review journey', async () => {
  // The fixture never asks a real coordinator or applies a live decision.
  async function reviewRoom(skin: string, width: number) {
    const base = fixtureFor(12);
    const request = {
      id: 41, state: 'needs-you', group: 'needs-you', owner: 'Atlas', news: 'Release is ready for review',
      lastNewsAt: NOW - 9000, openedAt: NOW - 10000, closedAt: null, revision: 3, parentRequestId: null,
      takenFrom: null, citedMessageIds: [], escalation: { at: NOW - 5000, reason: 'needs-proposal', actId: 8 },
    };
    const opened = await openApp(browser!, { skin, theme: PHOSPHOR, width }, {
      ...base, api: { ...base.api, '/health': { ok: true, caps: ['overlord-v1', 'overlord-route-v1'] } },
    });
    const { page, ctx } = opened;
    const writes: string[] = [];
    let revision = 3;
    await ctx.route('**/api/requests', route => route.fulfill({ json: { ok: true, at: NOW, requests: [
      { ...request, revision }, { ...request, id: 42, escalation: undefined, news: 'Ordinary hold' },
      { ...request, id: 43, closedAt: NOW, state: 'dropped' },
    ] } }));
    await ctx.route('**/api/requests/*/*', route => {
      writes.push(route.request().url());
      return route.fulfill({ json: { ok: true, applied: true, request: { id: 41, state: 'dropped', revision: revision + 1 }, outcomes: [] } });
    });
    await ctx.route('**/api/acts?*', route => route.fulfill({ json: { ok: true, measures: null, acts: [
      { id: 8, at: NOW - 5000, actor: { kind: 'overlord', subject: SID }, kind: 'escalate-request', requestId: 41,
        programme: 'Atlas', summary: 'Check the release plan', why: 'Proposal required', state: 'applied', outcome: null },
    ] } }));
    await page.goto(server!.origin + '/overlord');
    await page.waitForSelector('.oc-chat .oc-msg', { timeout: 15000 });
    const tab = (name: string) => page.getByRole('tab', { name: new RegExp(name) });
    return { ...opened, writes, change: () => { revision += 1; }, tab };
  }


  // Throne modes keep unsent drafts and reading positions across switches.
  {
    const { page, ctx, tab, writes } = await reviewRoom(REFINED, 1280);
    try {
      const general = page.locator('.oc-composer textarea');
      await general.fill('General draft');
      const scroll = page.locator('.oc-thread');
      await scroll.evaluate(el => { el.scrollTop = 60; });
      await tab('Waiting on you').click({ timeout: 3000 });
      const question = page.locator('[data-review] textarea');
      await question.fill('What is blocked?', { timeout: 3000 });
      await tab('Timeline').click();
      expect(await general.inputValue()).toBe('General draft');
      expect(await scroll.evaluate(el => el.scrollTop)).toBeCloseTo(60, 0);
      await tab('Waiting on you').click();
      expect(await question.inputValue()).toBe('What is blocked?');
      expect(writes).toEqual([]);
    } finally { await ctx.close(); }
  }

  // Throne activity includes recorded work, evidence and a return to live.
  {
    const { page, ctx } = await reviewRoom(INSTRUMENT, 1280);
    try {
      const rail = page.locator('[data-throne-rail]');
      await rail.getByText('Check the release plan').first().click({ timeout: 3500 });
      expect(await rail.textContent()).toContain('Proposal required');
      expect(await rail.textContent()).not.toContain('A short reply, off the record');
      await rail.getByText('Return to live').click();
      expect(await rail.getByText('Show older').isVisible()).toBe(true);
    } finally { await ctx.close(); }
  }

  // Throne inbox excludes generic holds and closed escalations.
  {
    const { ctx, page, tab } = await reviewRoom(REFINED, 1280);
    try {
      await tab('Waiting on you.*1').click({ timeout: 3500 });
      const rail = page.locator('[data-throne-rail]');
      expect(await rail.textContent()).not.toContain('Ordinary hold');
      expect(await rail.locator('a[href="/waiting"]').count()).toBe(1);
      await page.getByRole('button', { name: 'Later', exact: true }).click();
      await page.getByRole('button', { name: 'Resume review' }).click();
      expect(await page.locator('[data-review]').textContent()).toContain('Release is ready for review');
    } finally { await ctx.close(); }
  }

  // Throne review keeps advice separate from deciding.
  {
    const { ctx, page, tab, writes } = await reviewRoom(INSTRUMENT, 1280);
    try {
      await tab('Waiting on you').click({ timeout: 3500 });
      const review = page.locator('[data-review]');
      await review.getByText('Preview withdrawal').click();
      expect(await review.textContent()).toContain('#41');
      expect(await review.textContent()).toContain('Atlas');
      expect(writes).toEqual([]);
      await review.getByText('Cancel', { exact: true }).click();
      expect(writes).toEqual([]);
    } finally { await ctx.close(); }
  }

  // Throne review rechecks a changed request before confirmation.
  {
    const { ctx, page, tab, writes, change } = await reviewRoom(REFINED, 1280);
    try {
      await tab('Waiting on you').click({ timeout: 3500 });
      const review = page.locator('[data-review]');
      await review.getByText('Preview withdrawal').click();
      change();
      await review.getByText('Confirm withdrawal').click();
      await expect.poll(() => review.textContent()).toMatch(/changed/i);
      expect(writes).toEqual([]);
      await review.getByText('Preview withdrawal').click();
      await review.getByText('Confirm withdrawal').click();
      await expect.poll(() => writes.length).toBe(1);
      expect(writes.at(0)).toMatch(/requests\/41\/withdraw$/);
    } finally { await ctx.close(); }
  }

  // Throne modes fit phones and widescreen in both skins.
  {
    for (const skin of SKINS) for (const width of WIDTHS) {
      const { page, ctx, tab } = await reviewRoom(skin, width);
      try {
        if (width < 900) await page.getByRole('button', { name: /^Activity/ }).click({ timeout: 3500 });
        await tab('Waiting on you').press('Enter', { timeout: 3500 });
        await page.waitForSelector('[data-review] textarea', { timeout: 3500 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        if (width < 900) expect(await tab('Timeline').isVisible()).toBe(false);
        else expect(await page.locator('.shell-nav [data-throne-rail]').isVisible()).toBe(true);
      } finally { await ctx.close(); }
    }
  }
}, 150000);

// @promise OVD-S155, OVD-S157, OVD-S158, OVD-S160
it('Live fleet review works without routing, shares the report count and fills widescreen', async () => {
  for (const skin of SKINS) for (const width of [2560, 390, 1280, 360]) {
    const { page, ctx } = await openApp(browser!, { skin, theme: PHOSPHOR, width }, fixtureFor(5));
    const writes: string[] = [];
    const item = { program: 'Desktop Polish', kind: 'decide', title: 'Choose the pilot group', why: 'The upgrade needs verification',
      id: 41, revision: 3, state: 'open', raisedAt: NOW - 10000, neededBy: 'blocking', options: ['Pilot', 'All'], how: [], stale: false };
    const approval = { id: 41, childId: 'child', parentId: 'parent', agentId: 'agent', runId: 8, tool: 'Publish',
      class: 'write', askAt: NOW, input: 'sensitive arguments', ruled: null, holder: 'coordinator', horizon: null, denyCurrent: false };
    try {
      await ctx.route('**/api/requests', route => route.fulfill({ status: 503, json: { ok: false } }));
      await ctx.route('**/api/waiting', route => route.fulfill({ json: { ok: true, waiting: {
        items: [item, { ...item, id: 1, state: 'checking', title: 'Already checking' },
          ...Array.from({ length: 42 }, (_, i) => ({ ...item, id: 100 + i, title: 'Follow up ' + i, neededBy: 'later' }))],
        approvals: [approval],
      } } }));
      page.on('request', r => { if (r.method() === 'POST' && /\/(items|requests|approvals|prompt)(\/|$)/.test(r.url())) writes.push(r.url()); });
      await page.goto(server!.origin + '/overlord');
      await page.waitForSelector('.oc-chat .oc-msg', { timeout: 15000 });
      const rail = page.locator('[data-throne-rail]');
      const open = async () => {
        if (width < 900) await page.getByRole('button', { name: /^Activity/ }).click({ timeout: 3500 });
      };
      if (width === 2560) {
        const box = await page.locator('[data-overlord-place]').boundingBox();
        expect(box!.width).toBeGreaterThan(2050);
        const thread = await page.locator('.oc-thread').boundingBox();
        expect(thread!.x - (await page.locator('.shell-nav').boundingBox())!.width).toBeLessThanOrEqual(48);
        await page.getByText('44 items waiting on you', { exact: true }).first().waitFor({ timeout: 3500 });
      }
      await open();
      await page.getByRole('tab', { name: /Waiting on you.*44/ }).click({ timeout: 3500 });
      const review = page.locator('[data-review]');
      await review.getByRole('heading', { name: 'Choose the pilot group' }).waitFor({ timeout: 3500 });
      expect(await review.locator('a[href="/waiting/41"]').count()).toBe(1);
      expect(await review.textContent()).toContain('The upgrade needs verification');
      await review.locator('textarea').fill('Which group?');
      await open();
      expect(await rail.textContent()).not.toContain('Already checking');
      await rail.getByRole('button', { name: /Publish/ }).click({ timeout: 3500 });
      expect(await review.locator('textarea').inputValue()).toBe('');
      expect(await review.textContent()).toContain('Publish');
      await review.locator('textarea').fill('Permission question');
      await open();
      await rail.getByRole('button', { name: /Choose the pilot group/ }).click({ timeout: 3500 });
      expect(await review.locator('textarea').inputValue()).toBe('Which group?');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect(await review.locator('textarea').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight)).toBe(true);
      expect(writes).toEqual([]);
    } finally { await ctx.close(); }
  }
}, 150000);

// @promise OVD-S157, OVD-S158
it('Review includes session questions, limits and review caps without deciding them', async () => {
  for (const skin of SKINS) for (const width of [2560, 390, 1280, 360]) {
    const base = fixtureFor(2);
    const limited = width < 2000;
    const session = fleetSession({ id: 'review-worker', bucket: 'attention', bucketSince: NOW - 2000,
      limitWait: limited ? { account: 'pilot', since: NOW, reset: NOW + 60000, waiting: false, waitingBy: null } : null });
    const runs = limited ? [{ id: 41, program: 'kit', programTitle: 'Kit', wave: 2, waveOf: 5, sessionId: session.id,
      workspace: session.id, state: 'working', kind: 'work', closedAt: null, openedAt: NOW - 10000,
      items: { done: 0, total: 1 }, reviewCap: { askedAt: NOW, liftedAt: null, rounds: 3, cap: 3 } }] : [];
    const waiting = { cleared: [], goals: [], items: Array.from({ length: 47 }, (_, id) => ({ id: id + 1, program: 'kit', title: 'Choice ' + id,
      state: 'open', kind: 'decide', why: 'Pilot', options: [], how: [], raisedAt: NOW, neededBy: 'later' })), approvals: [] };
    const { page, ctx } = await openApp(browser!, { skin, theme: PHOSPHOR, width }, {
      ...base, api: { ...base.api, '/api/waiting': { ok: true, waiting }, '/api/runs': runs },
      fleetFrames: [{ type: 'fleet', sessions: [fleetSession({ id: SID }), session] }, { type: 'runs', runs }, { type: 'waiting', waiting }],
    });
    const writes: string[] = [];
    try {
      page.on('request', r => { if (r.method() === 'POST' && /\/(runs|sessions|items|requests|approvals|prompt)(\/|$)/.test(r.url())) writes.push(r.url()); });
      await page.goto(server!.origin + '/overlord');
      await page.waitForSelector('.oc-chat .oc-msg', { timeout: 15000 });
      const rail = page.locator('[data-throne-rail]');
      const review = page.locator('[data-review]');
      const open = async () => {
        if (width < 900) await page.getByRole('button', { name: /^Activity/ }).click({ timeout: 3500 });
      };
      const count = limited ? 50 : 48;
      if (width === 2560) await page.getByText('48 items waiting on you', { exact: true }).first().waitFor({ timeout: 5000 });
      await open();
      await rail.getByRole('tab', { name: new RegExp('Waiting on you.*' + count) }).click({ timeout: 3500 });
      await open();
      await rail.getByRole('button', { name: /Session question/ }).click({ timeout: 3500 });
      expect(await review.locator('a[href="/s/review-worker"]').count()).toBe(1);
      expect(await review.textContent()).toContain('Chat only');
      await review.locator('textarea').fill('Question draft');
      if (limited) {
        await open();
        await rail.getByRole('button', { name: /Usage limit/ }).click({ timeout: 3500 });
        expect(await review.locator('textarea').inputValue()).toBe('');
        expect(await review.locator('[data-session="review-worker"]').count()).toBe(1);
        await open();
        await rail.getByRole('button', { name: /Review cap/ }).click({ timeout: 3500 });
        expect(await review.getByRole('button', { name: /Lift cap/ }).count()).toBe(1);
        await open();
        await rail.getByRole('button', { name: /Session question/ }).click({ timeout: 3500 });
        expect(await review.locator('textarea').inputValue()).toBe('Question draft');
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect(writes).toEqual([]);
    } finally { await ctx.close(); }
  }
}, 150000);

// @promise OVD-S155, OVD-S157, OVD-S160
it('Phone modes and both composers fit the visible keyboard viewport', async () => {
  for (const skin of SKINS) {
    const base = fixtureFor(24);
    const waiting = { cleared: [], goals: [], approvals: [], items: Array.from({ length: 38 }, (_, i) => ({
      id: i + 1, program: 'Desktop Polish', title: 'Choose the pilot group ' + (i + 1), why: 'The upgrade needs verification.',
      state: 'open', kind: 'decide', options: ['Pilot', 'All'], how: [], raisedAt: NOW - 10000, neededBy: 'blocking',
    })) };
    const { page, ctx } = await openApp(browser!, { skin, theme: PHOSPHOR, width: 390 }, {
      ...base, api: { ...base.api, '/api/waiting': { ok: true, waiting } },
      fleetFrames: [...base.fleetFrames, { type: 'runs', runs: [] }, { type: 'waiting', waiting }],
    });
    try {
      await page.goto(server!.origin + '/overlord');
      const timeline = page.locator('.oc-composer textarea');
      await timeline.waitFor({ timeout: 15000 });
      const modes = page.getByRole('group', { name: 'Throne Room views' });
      const queue = modes.getByRole('button', { name: /Waiting on you.*38/ });
      await queue.waitFor({ timeout: 3500 });
      expect((await page.locator('.oc-thread').boundingBox())!.y).toBeLessThanOrEqual(150);
      const keyboard = async (height: number) => {
        await page.setViewportSize({ width: 390, height });
      };
      const fits = async (reader: string, input: string, height: number) => {
        await expect.poll(async () => {
          const box = await page.locator(input).boundingBox();
          const list = await page.locator(reader).boundingBox();
          return !!box && !!list && box.y + box.height <= height + 1 && list.height >= 90 &&
            list.y >= 0 && list.y + list.height <= box.y + 1;
        }, { timeout: 3500 }).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
      };
      await timeline.fill('Timeline draft');
      await keyboard(375);
      await fits('.oc-thread', '.oc-composer', 375);
      await queue.click({ timeout: 3000 });
      const review = page.locator('[data-review]');
      await review.locator('textarea').fill('Decision draft', { timeout: 3000 });
      await fits('.tm-reading', '.tm-compose', 375);
      await review.getByRole('button', { name: 'Next decision' }).click({ timeout: 3500 });
      expect(await review.locator('textarea').inputValue()).toBe('');
      await review.getByRole('button', { name: 'Previous decision' }).click({ timeout: 3500 });
      expect(await review.locator('textarea').inputValue()).toBe('Decision draft');
      await keyboard(844);
      await modes.getByRole('button', { name: 'Timeline' }).click({ timeout: 3000 });
      expect(await timeline.inputValue()).toBe('Timeline draft');
      for (const [width, height] of [[320, 568], [812, 375]] as const) {
        await page.setViewportSize({ width, height });
        await fits('.oc-thread', '.oc-composer', height);
        await modes.getByRole('button', { name: /^Activity/ }).click({ timeout: 3000 });
        await page.getByRole('dialog', { name: 'Activity' }).waitFor({ timeout: 3000 });
        await page.keyboard.press('Escape');
      }
    } finally { await ctx.close(); }
  }
}, 80000);

// These replay assertions inspect the bound conversation. The history can
// paint first and be replaced while the designation arrives (#5940).
async function waitForBoundThrone(page: Page): Promise<void> {
  await page.locator('[data-throne-head][data-ready]').waitFor({ state: 'attached', timeout: 15000 });
}

// @promise OVD-S156
it('Structured replies and clean activity previews preserve evidence without external images', async () => {
  for (const skin of SKINS) for (const width of [390, 1440, 2560]) {
    const base = fixtureFor(3);
    const text = '**Release summary**\n\n- **Installer** passed\n- Review `setup.log`\n\n> Check the pilot group.\n\n![trace](https://example.invalid/tracker)\n\n<script>bad()</script>';
    const entries = [message(11, NOW - 60000, { text: 'Can we ship?' }), replyEntry(101, NOW - 30000, { text })];
    const { page, ctx } = await openApp(browser!, { skin, theme: PHOSPHOR, width }, {
      ...base, api: { ...base.api, '/api/overlord/chat': { ...(threadOf(3) as object), entries } },
    });
    try {
      const requests: string[] = [];
      page.on('request', r => { if (r.url().includes('example.invalid')) requests.push(r.url()); });
      await page.goto(server!.origin + '/overlord');
      await waitForBoundThrone(page);
      const answer = page.locator('.oc-reply-text');
      await answer.waitFor({ timeout: 15000 });
      expect(await answer.locator('strong').allTextContents()).toEqual(['Release summary', 'Installer']);
      expect(await answer.locator('li').count()).toBe(2);
      expect(await answer.locator('li code').textContent()).toBe('setup.log');
      expect(await answer.locator('blockquote').count()).toBe(1);
      expect(await answer.locator('img,script').count()).toBe(0);
      if (width < 900) await page.getByRole('button', { name: /^Activity/ }).click({ timeout: 3500 });
      const row = page.locator('.tm-event .tm-row').filter({ hasText: 'Release summary' }).first();
      await row.waitFor({ timeout: 3500 });
      expect(await row.innerText()).not.toContain('**');
      await row.click();
      expect(await page.locator('.tm-event .tm-proof strong').first().textContent()).toBe('Release summary');
      expect(requests).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    } finally { await ctx.close(); }
  }
}, 90000);

// @promise OVD-S160
it('Guided recovery offers the live session action once and groups advanced settings', async () => {
  for (const skin of SKINS) for (const width of [390, 1440, 2560]) {
    const base = fixtureFor(3);
    const session = { ...fleetSession({ id: SID, project: 'overlord', bucket: 'idle' }),
      generation: { kind: 'live', n: 5, term: 1, due: { kind: 'none' } } };
    const { page, ctx } = await openApp(browser!, { skin, theme: PHOSPHOR, width }, {
      ...base, fleetFrames: [{ type: 'fleet', sessions: [session] }],
    });
    try {
      const calls: string[] = [];
      await ctx.route('**/api/sessions/*/renew', route => {
        calls.push(route.request().url());
        return route.fulfill({ json: { ok: true, id: 9, shadow: false } });
      });
      await page.goto(server!.origin + '/settings/overlord');
      await page.locator('[data-settings-overlord]').waitFor({ timeout: 15000 });
      const panel = page.getByRole('region', { name: 'Overlord recovery' });
      await panel.waitFor({ timeout: 3500 });
      const renew = panel.getByRole('button', { name: 'Renew now' });
      await renew.waitFor({ timeout: 3500 });
      expect(await panel.textContent()).toMatch(/chat/i);
      expect(await page.locator('details[data-settings-group]:not([open])').count()).toBeGreaterThanOrEqual(2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect(calls).toEqual([]);
      await renew.click({ timeout: 3500 });
      await expect.poll(() => calls.length).toBe(1);
      expect(calls[0]).toContain('/api/sessions/' + SID + '/renew');
      expect(await renew.isDisabled()).toBe(true);
      expect(await panel.textContent()).toMatch(/requested/i);
    } finally { await ctx.close(); }
  }
}, 90000);

// @promise OVD-S156
it('Keeps the warning and question visible on replay even when a tool count is recorded', async () => {
  for (const skin of SKINS) for (const width of [390, 1440, 2560]) {
    const base = fixtureFor(3);
    const warning = 'Approval required before restarting';
    const question = 'Should I wait for the build?';
    const before = warning + '\n\n' + question;
    const entries = [replyEntry(101, NOW - 30000, {
      text: before + '\n\n**No changes made**', work: { answerAt: before.length + 2, toolCount: 1 },
    })];
    const { page, ctx } = await openApp(browser!, { skin, theme: PHOSPHOR, width }, {
      ...base, socketFrames: {}, api: { ...base.api, '/api/overlord/chat': { ...(threadOf(3) as object), entries } },
    });
    try {
      await page.goto(server!.origin + '/overlord');
      const reply = page.locator('.oc-reply');
      await waitForBoundThrone(page);
      await reply.locator('strong').filter({ hasText: 'No changes made' }).waitFor({ timeout: 15000 });
      for (const text of [warning, question]) expect(await reply.getByText(text, { exact: true }).isVisible(), text).toBe(true);
      expect(await reply.getByRole('button', { name: /^1 tool call$/ }).count()).toBe(0);
    } finally { await ctx.close(); }
  }
}, 90000);

// Compare the live transcript with the same backlog on replay once its replies
// are recorded. Even matching prose and a complete result cannot prove a turn.
// @promise OVD-S156
it('Keeps uncertain, failed and operator-facing calls inline before and after recording', async () => {
  for (const skin of SKINS) for (const stale of [false, true]) {
    const base = fixtureFor(3);
    const cases = stale ? ['stale term'] : [
      'missing work', 'invalid offset', 'wrong count', 'cut input', 'cut output', 'failed',
      'ExitPlanMode', 'SendUserFile', 'reused first', 'reused again',
      'duplicate result', 'failure then success', 'result before call', 'result after answer', 'result in next turn',
    ];
    const events: unknown[] = [];
    const entries = cases.map((reason, i) => {
      const at = 7 * i;
      const step = 'Checking ' + reason;
      const answer = 'Reviewed ' + reason;
      const toolId = reason.startsWith('reused') ? 'same-call' : 'call-' + i;
      const name = reason === 'ExitPlanMode' || reason === 'SendUserFile' ? reason : 'Bash';
      const result = { kind: 'tool_result', ts: ts(at + 2), toolId, text: reason, isError: reason === 'failed',
        truncatedBytes: reason === 'cut output' ? 5 : 0 };
      // The last result alone can look successful even when the stream does
      // not prove a unique result between this call and this answer.
      events.push(
        { kind: 'user', uuid: 'open-' + i, ts: ts(at), text: 'Review ' + reason },
        { kind: 'assistant', uuid: 'step-' + i, ts: ts(at + 1), text: step },
        ...(reason === 'result before call' ? [{ ...result, ts: ts(at + 1) }] : []),
        { kind: 'tool_use', uuid: 'step-' + i, ts: ts(at + 1), toolId, name,
          input: JSON.stringify({ command: 'echo ' + reason }), truncatedBytes: reason === 'cut input' ? 5 : 0 },
      );
      if (reason === 'duplicate result') events.push(result);
      if (reason === 'failure then success') events.push({ ...result, isError: true, text: 'Failed' });
      const late = reason === 'result after answer' || reason === 'result in next turn';
      if (!late) events.push(result);
      events.push({ kind: 'assistant', uuid: 'answer-' + i, ts: ts(at + 3), text: answer });
      if (reason === 'result in next turn') events.push({ kind: 'user', uuid: 'next-' + i, ts: ts(at + 4), text: 'Next question' });
      if (late) events.push({ ...result, ts: ts(at + 5) });
      const work = { answerAt: step.length + (reason === 'invalid offset' ? 3 : 2), toolCount: reason === 'wrong count' ? 2 : 1 };
      return replyEntry(101 + i, Date.parse(ts(at + 3)), {
        entryUuid: 'answer-' + i, text: step + '\n\n' + answer, ...(reason === 'missing work' ? {} : { work }),
      });
    });
    const designation = stale ? { ...ROW, term: 2, designatedTerm: 2 } : ROW;
    const { page, ctx } = await openApp(browser!, { skin, theme: PHOSPHOR, width: 1440 }, {
      ...base, api: { ...base.api, '/api/overlord/designation': { ok: true, designation } },
      socketFrames: { [`/ws/session/${SID}`]: [{ type: 'backlog', uuid: 'conv-1', offset: events.length, file: 'f', missing: false, events }] },
    });
    try {
      let recorded = false;
      await ctx.route('**/api/overlord/chat', route => route.fulfill({ json: { ...(threadOf(3) as object), entries: recorded ? entries : [] } }));
      const chat = page.locator('.oc-chat');
      const inline = async () => {
        await chat.locator('.oc-pane-turn-text').filter({ hasText: 'Review ' + cases[cases.length - 1] }).waitFor({ timeout: 15000 });
        const cards = chat.locator('.toolcard');
        expect(await cards.count(), cases.join(', ')).toBe(cases.length);
        for (const [i, reason] of cases.entries()) expect(await cards.nth(i).isVisible(), reason).toBe(true);
        expect(await chat.getByRole('button', { name: /^\d+ tool calls?$/ }).count()).toBe(0);
        expect(await chat.textContent()).not.toContain('Details unavailable');
      };
      await page.goto(server!.origin + '/overlord');
      await inline();
      recorded = true;
      await page.reload();
      await chat.locator('.oc-reply-text').filter({ hasText: 'Reviewed ' + cases[cases.length - 1] }).waitFor({ timeout: 15000 });
      await inline();
    } finally { await ctx.close(); }
  }
}, 90000);

// An offset is evidence of a boundary, never permission to hide authored text.
// Exercise the disclosure with real tool rows in the same turn.
// @promise OVD-S156
it.fails('Verified work has one keyboard disclosure and keeps the answer and uncertain text visible', async () => {
  for (const skin of SKINS) for (const width of [390, 1440, 2560]) {
    const base = fixtureFor(3);
    const progress = String.fromCodePoint(128994) + ' Checking';
    const warning = 'Approval required before restarting';
    const preamble = progress + '\n\n' + warning;
    const work = { answerAt: Array.from(preamble).length + 2, toolCount: 1 };
    const events = [
      { kind: 'user', uuid: 'opener', ts: ts(1), text: 'Review the build' },
      { kind: 'assistant', uuid: 'step', ts: ts(2), text: preamble },
      { kind: 'tool_use', uuid: 'step', ts: ts(2), toolId: 'call', name: 'Bash', input: JSON.stringify({ command: 'git status' }) },
      { kind: 'tool_result', ts: ts(3), toolId: 'call', text: 'clean', isError: false },
      { kind: 'assistant', uuid: 'answer', ts: ts(4), text: '**Ready**\n\nReview first' },
    ];
    const entries = [
      replyEntry(100, NOW - 60000, { text: 'Legacy warning\n\nKeep this visible' }),
      replyEntry(101, NOW - 30000, { entryUuid: 'answer', text: preamble + '\n\n**Ready**\n\nReview first', work }),
    ];
    const { page, ctx } = await openApp(browser!, { skin, theme: PHOSPHOR, width }, {
      ...base, socketFrames: { [`/ws/session/${SID}`]: [{ type: 'backlog', uuid: 'conv-1', offset: events.length, file: 'f', missing: false, events }] },
      api: { ...base.api, '/api/overlord/chat': { ...(threadOf(3) as object), entries } },
    });
    try {
      await page.goto(server!.origin + '/overlord');
      const answers = page.locator('.oc-reply-text');
      await answers.filter({ hasText: 'Review first' }).waitFor({ timeout: 15000 });
      await page.locator('.oc-chat .oc-pane-turn-text').filter({ hasText: 'Review the build' }).waitFor({ timeout: 15000 });
      expect(await answers.filter({ hasText: 'Legacy warning' }).count()).toBe(1);
      expect(await answers.locator('strong').allTextContents()).toContain('Ready');
      const control = page.getByRole('button', { name: '1 tool call' });
      expect(await control.count()).toBe(1);
      expect(await control.getAttribute('aria-expanded')).toBe('false');
      const visible = async () => {
        for (const words of [warning, progress, 'Review first']) {
          const text = answers.filter({ hasText: words });
          expect(await text.count(), words).toBe(1);
          expect(await text.isVisible()).toBe(true);
        }
      };
      const tools = page.locator('.oc-chat .toolcard');
      await visible();
      expect(await tools.count()).toBe(0);
      await control.press('Enter');
      expect(await control.getAttribute('aria-expanded')).toBe('true');
      expect(await tools.count()).toBe(1);
      expect(await tools.isVisible()).toBe(true);
      expect(await tools.textContent()).toContain('git status');
      expect(await tools.textContent()).toContain('clean');
      expect(await tools.locator('.tool-row').count()).toBe(0);
      await visible();
      await control.press('Space');
      expect(await control.getAttribute('aria-expanded')).toBe('false');
      expect(await tools.count()).toBe(0);
      await visible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    } finally { await ctx.close(); }
  }
}, 90000);

// @promise OVD-S156
it('Keeps warnings and answers together when a reply is cut or its work evidence is invalid', async () => {
  for (const skin of SKINS) for (const width of [390, 1440, 2560]) {
    const base = fixtureFor(3);
    const cases = [
      { warning: 'Cut warning', cut: true, toolCount: 1, shift: 0 },
      { warning: 'Offset warning', cut: false, toolCount: 1, shift: 1 },
      { warning: 'Count warning', cut: false, toolCount: 0, shift: 0 },
    ];
    const entries = cases.map(({ warning, cut, toolCount, shift }, i) => replyEntry(100 + i, NOW - (3 - i) * 10000, {
      text: warning + '\n\n**Review before acting**', cut, work: { toolCount, answerAt: warning.length + 2 + shift },
    }));
    const { page, ctx } = await openApp(browser!, { skin, theme: PHOSPHOR, width }, {
      ...base, api: { ...base.api, '/api/overlord/chat': { ...(threadOf(3) as object), entries } },
    });
    try {
      await page.goto(server!.origin + '/overlord');
      await waitForBoundThrone(page);
      for (const { warning } of cases) {
        const whole = page.locator('.oc-reply-text').filter({ hasText: warning });
        await whole.waitFor({ state: 'visible', timeout: 15000 });
        expect(await whole.getByText('Review before acting', { exact: true }).isVisible()).toBe(true);
      }
      expect(await page.getByRole('button', { name: /^\d+ tool calls?$/ }).count()).toBe(0);
    } finally { await ctx.close(); }
  }
}, 90000);
