import { afterEach, describe, expect, it, vi } from 'vitest';
import { StrictMode, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { LifecycleGap, LifecycleQueryResult, MirroredLifecycleEvent } from '../../shared/api';
import { HistoryTab } from '../src/session/HistoryTab';
import { exactWhen } from '../src/session/journalWords';
import { SessionScreen } from '../src/screens/SessionScreen';
// W2 Task S2d: the session menu's items and the model/effort chips are command doors, run by the one layer
// `app.tsx` mounts above the screen; a case that drives them mounts it beside, as the app does.
import { CommandLayer } from '../src/command/CommandLayer';
import { createSessionStore } from '../src/stores/session';
import { api } from '../src/lib/api';

const exitMotion = vi.hoisted(() => ({ held: false }));
// A sheet whose exit motion has not ended keeps its content mounted while `open` is false; off by default (the real sheet).
vi.mock('@overlord/ui', async (importOriginal) => {
  const real = await importOriginal<typeof import('@overlord/ui')>();
  function Sheet(props: Parameters<typeof real.Sheet>[0]): ReactNode {
    if (!exitMotion.held) return <real.Sheet {...props} />;
    return <div data-open={String(props.open)}>{props.children}</div>;
  }
  return { ...real, Sheet };
});

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); exitMotion.held = false; });

const T0 = 1_755_000_000_000;

const ev = (over: Partial<MirroredLifecycleEvent> = {}): MirroredLifecycleEvent => ({
  uid: '1755000000000000000.100.1', at: T0, act: 'archive', badact: null,
  outcome: 'done', badoutcome: null, id: 'demo-quiet-basin', tx: null,
  verb: 'ws-archive', refusal: null, detail: null, truncated: false,
  obs: {
    cg: 'pane', cgraw: '0::/app.slice/tmux-spawn-x.scope', pid: 100, ppid: 1,
    pane: 'cc-demo-quiet-basin', paneWhy: null, tty: true, ssh: null,
  },
  dec: { surface: 'cli', actor: 'the operator', reason: 'merged:#42', crosspool: null },
  meas: null, raw: '{}', gen: '1755000000000000000', ingestedAt: T0 + 500,
  ...over,
});

const gap = (over: Partial<LifecycleGap> = {}): LifecycleGap => ({
  at: T0 + 60_000, gen: '1755000000000000000', reason: 'shrank',
  detail: 'generation shrank below its cursor; re-read from 0', lostFrom: null, lostTo: null,
  ...over,
});

const stub = (r: LifecycleQueryResult) => vi.spyOn(api, 'lifecycle').mockResolvedValue(r);
const tab = () => render(<HistoryTab id="demo-quiet-basin" open onClose={() => {}} />);
/** Open an event the way a reader does: its one control. */
const open = (row: Element): void => { fireEvent.click(row.querySelector('.htl-head')!); };
const firstEvent = async (): Promise<Element> => {
  await waitFor(() => expect(document.querySelector('.htl-event')).not.toBeNull());
  return document.querySelector('.htl-event')!;
};
/** jsdom lays nothing out: a get/set `scrollTop` that records each write's element class, and a `scrollHeight` of 320 px
 *  per event the element holds (two events: 640), so a longer history has a further end. Given a `view` height, a write is
 *  clamped to the scroll range as a browser does (the write is still recorded as asked). Returns the writes and the restore. */
function standInScroll(view?: number): { writes: [string, number][]; restore: () => void } {
  const scrollTop = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
  const scrollHeight = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight');
  const at = new WeakMap<Element, number>();
  const writes: [string, number][] = [];
  Object.defineProperty(Element.prototype, 'scrollTop', {
    configurable: true,
    get(this: Element) { return at.get(this) ?? 0; },
    set(this: Element, v: number) {
      at.set(this, view === undefined ? v : Math.min(Math.max(0, v), Math.max(0, this.scrollHeight - view)));
      writes.push([this.className, v]);
    },
  });
  Object.defineProperty(Element.prototype, 'scrollHeight', {
    configurable: true,
    get(this: Element) {
      return this.classList.contains('htl-scroll') ? 320 * this.querySelectorAll('.htl-event').length : 0;
    },
  });
  return {
    writes,
    restore: () => {
      if (scrollTop !== undefined) Object.defineProperty(Element.prototype, 'scrollTop', scrollTop);
      if (scrollHeight !== undefined) Object.defineProperty(Element.prototype, 'scrollHeight', scrollHeight);
    },
  };
}
const twoEvents = (): LifecycleQueryResult => ({ events: [ev({ uid: 'a' }), ev({ uid: 'b', at: T0 + 1_000 })], gaps: [] });
const closed = (): ReactNode => <HistoryTab id="demo-quiet-basin" open={false} onClose={() => {}} />;
const opened = (): ReactNode => <HistoryTab id="demo-quiet-basin" open onClose={() => {}} />;
const scrollerNow = (): HTMLElement | null => document.querySelector<HTMLElement>('.htl-scroll');
const freshScroller = async (): Promise<HTMLElement> => {
  await waitFor(() => expect(scrollerNow()).not.toBeNull());
  return scrollerNow()!;
};
const scrollerGone = async (): Promise<void> => {
  await waitFor(() => expect(scrollerNow(), 'closed, the timeline is gone').toBeNull());
};

describe('HistoryTab', () => {
  it('fetches on open and not while closed', async () => {
    const spy = stub({ events: [ev()], gaps: [] });
    const { rerender } = render(<HistoryTab id="demo-quiet-basin" open={false} onClose={() => {}} />);
    expect(spy).not.toHaveBeenCalled();
    rerender(<HistoryTab id="demo-quiet-basin" open onClose={() => {}} />);
    await waitFor(() => expect(spy).toHaveBeenCalledWith('demo-quiet-basin'));
  });

  it('renders obs and dec side by side in ONE opened event — two families, never a merged who (R3)', async () => {
    stub({ events: [ev()], gaps: [] });
    tab();
    const row = await firstEvent();
    open(row);
    const detail = row.querySelector('.htl-detail')!;
    expect(detail.querySelector('.htl-obs')!.textContent).toBe('Observedpane · cc-demo-quiet-basin');
    expect(detail.querySelector('.htl-dec')!.textContent).toBe('Declaredcli · the operator — merged:#42');
    // The declared reason renders VERBATIM — attribution, not authentication.
    expect(row.querySelectorAll('.htl-obs, .htl-dec')).toHaveLength(2);
  });

  it('gives disagrees its own colour hook', async () => {
    // The supervisor passes no flags, so a `pwa` declaration from it is the
    // real disagreement shape (shared/api.ts's DEC_CORROBORATES).
    stub({
      events: [ev({
        obs: { cg: 'supervisor', cgraw: '0::/app.slice/claude-session@x.service', pid: 1, ppid: 1, pane: null, paneWhy: null, tty: false, ssh: null },
        dec: { surface: 'pwa', actor: null, reason: null, crosspool: null },
      })],
      gaps: [],
    });
    tab();
    open(await firstEvent());
    expect(document.querySelector('.htl-corr[data-corr="disagrees"]')!.textContent).toBe('disagrees');
  });

  it('marks a disagreement at rest: the row carries it for the dot, and says it to a screen reader', async () => {
    // Review fix round 1 (F2): with twenty rows closed, nothing else would say which one disagrees. The mark is drawn
    // (history-timeline.css) and spoken; no visible word is added at rest.
    stub({
      events: [
        ev({
          uid: 'x',
          obs: { cg: 'supervisor', cgraw: '0::/app.slice/claude-session@x.service', pid: 1, ppid: 1, pane: null, paneWhy: null, tty: false, ssh: null },
          dec: { surface: 'pwa', actor: null, reason: null, crosspool: null },
        }),
        ev({ uid: 'y', at: T0 + 1_000 }),
      ],
      gaps: [],
    });
    tab();
    await waitFor(() => expect(document.querySelectorAll('.htl-event')).toHaveLength(2));
    const [disagrees, agrees] = [...document.querySelectorAll('.htl-event')];
    expect(disagrees!.getAttribute('data-corr')).toBe('disagrees');
    expect(disagrees!.querySelector('.htl-detail'), 'still closed').toBeNull();
    const spoken = disagrees!.querySelector('.htl-head .sr-only.htl-said-corr');
    // Wave 269 (F20): said at rest it names what disagrees, since "disagrees" alone has no subject beside a sentence;
    // the opened chip, beside the two families it relates, keeps its one word.
    expect(spoken?.textContent, 'the disagreement is said at rest').toBe('observed and declared disagree');
    expect(agrees!.hasAttribute('data-corr'), 'an agreeing row carries no mark').toBe(false);
    expect(agrees!.querySelector('.htl-said-corr')).toBeNull();
    open(disagrees!);
    expect(disagrees!.querySelector('.htl-corr[data-corr="disagrees"]')!.textContent, 'the opened chip keeps its word').toBe('disagrees');
  });

  it('opens with the timeline, and only it, at its end, and marks it scrolled until it is back at the top', async () => {
    // Desktop polish wave 269 (F14, F17): the sheet opens on the newest event by writing the timeline's own scroll
    // position, once and nowhere else; and while that scroller is not at its top it says so (`data-scrolled`), which the
    // stylesheet reads to fade the row passing under the sheet's title. jsdom lays nothing out, so the scroll geometry is
    // a stand-in (`standInScroll`).
    const { writes, restore } = standInScroll();
    try {
      stub(twoEvents());
      tab();
      await firstEvent();
      const scroller = document.querySelector<HTMLElement>('.htl-scroll')!;
      expect(writes, 'only the timeline is scrolled, once, to its end').toEqual([['htl-scroll', 640]]);
      expect(scroller.getAttribute('data-scrolled'), 'a timeline scrolled off its top says so').toBe('true');
      scroller.scrollTop = 0;
      fireEvent.scroll(scroller);
      expect(scroller.hasAttribute('data-scrolled'), 'back at its top it does not').toBe(false);
    } finally {
      restore();
    }
  });

  it('reopened, the timeline opens at its end while its history is read again, and its mark agrees with its position', async () => {
    // Wave 269 (fix round 1, F1) pinned the stale top as the expectation here: the tab stays mounted while the sheet is
    // closed, so the sheet drew a fresh scroller at its top from the last history while the new read was pending, and
    // the mark (`data-scrolled`) was cleared to match. That left a reopened sheet at the OLDEST row. Wave 274 cures it:
    // the reopened timeline is taken to its end as soon as its scroller mounts, and the mark is read after that write,
    // so it agrees with the position. The scroll geometry is the stand-in of the opening case above.
    const { writes, restore } = standInScroll();
    try {
      const spy = stub(twoEvents());
      const { rerender } = tab();
      await firstEvent();
      const first = scrollerNow()!;
      // The sheet is closed away from its end.
      first.scrollTop = 0;
      fireEvent.scroll(first);
      writes.length = 0;
      rerender(closed());
      await scrollerGone();
      expect(writes, 'a closing timeline is not moved').toEqual([]);
      expect(first.scrollTop, 'the closed timeline stays where it was left').toBe(0);
      writes.length = 0;
      spy.mockReturnValue(new Promise<LifecycleQueryResult>(() => {}));
      rerender(opened());
      const again = await freshScroller();
      expect(spy, 'the history is read again').toHaveBeenCalledTimes(2);
      expect(again, 'a fresh scroller').not.toBe(first);
      expect(writes, 'the reopened timeline is scrolled once, to its end').toEqual([['htl-scroll', 640]]);
      expect(again.scrollTop, 'at its end').toBe(640);
      expect(again.getAttribute('data-scrolled'), 'its mark agrees with its position').toBe(again.scrollTop > 0 ? 'true' : null);
      expect(again.getAttribute('data-scrolled')).toBe('true');
    } finally {
      restore();
    }
  });

  it('closed and reopened during the exit motion, the held timeline keeps its place and mark, then opens at its end', async () => {
    // The real sheet unmounts its content in the commit after `open` turns false; in a browser the content stays through
    // the exit motion. The stand-in sheet keeps it, so `open` alone is what re-runs the effect on a held scroller.
    exitMotion.held = true;
    const { writes, restore } = standInScroll();
    try {
      const spy = stub(twoEvents());
      const { rerender } = tab();
      const el = await freshScroller();
      await waitFor(() => expect(el.scrollTop).toBe(640));
      expect(el.getAttribute('data-scrolled')).toBe('true');
      // The reader scrolls up part way.
      el.scrollTop = 320;
      fireEvent.scroll(el);
      writes.length = 0;
      rerender(closed());
      expect(scrollerNow(), 'the closing sheet still holds its timeline').toBe(el);
      expect(writes, 'a closing timeline is not moved').toEqual([]);
      expect(el.scrollTop).toBe(320);
      expect(el.getAttribute('data-scrolled'), 'a closing timeline keeps its mark while it is scrolled').toBe('true');
      spy.mockReturnValue(new Promise<LifecycleQueryResult>(() => {}));
      rerender(opened());
      await act(async () => {});
      expect(spy).toHaveBeenCalledTimes(2);
      expect(scrollerNow(), 'the same timeline').toBe(el);
      expect(writes, 'the reopening writes the end once').toEqual([['htl-scroll', 640]]);
      expect(el.scrollTop, 'at its end').toBe(640);
      expect(el.getAttribute('data-scrolled')).toBe('true');
    } finally {
      restore();
    }
  });

  it('reopened, a reread that lands with a history that fits clears the mark', async () => {
    // Three events scroll 560 in a 400 px view; one event fits, so the landing write is clamped to 0 and the mark goes.
    const { writes, restore } = standInScroll(400);
    try {
      const three: LifecycleQueryResult = {
        events: [ev({ uid: 'a' }), ev({ uid: 'b', at: T0 + 1_000 }), ev({ uid: 'c', at: T0 + 2_000 })], gaps: [],
      };
      const spy = stub(three);
      const { rerender } = tab();
      await waitFor(() => expect(document.querySelectorAll('.htl-event')).toHaveLength(3));
      expect(scrollerNow()!.scrollTop).toBe(560);
      expect(scrollerNow()!.getAttribute('data-scrolled')).toBe('true');
      rerender(closed());
      await scrollerGone();
      let land!: (r: LifecycleQueryResult) => void;
      spy.mockReturnValue(new Promise<LifecycleQueryResult>((res) => { land = res; }));
      rerender(opened());
      const el = await freshScroller();
      expect(el.scrollTop, 'the held three-event history is at its end').toBe(560);
      expect(el.getAttribute('data-scrolled')).toBe('true');
      writes.length = 0;
      land({ events: [ev({ uid: 'a' })], gaps: [] });
      await waitFor(() => expect(document.querySelectorAll('.htl-event')).toHaveLength(1));
      expect(scrollerNow(), 'the same timeline').toBe(el);
      expect(writes, 'the landing write').toEqual([['htl-scroll', 320]]);
      expect(el.scrollTop, 'a history that fits sits at its top').toBe(0);
      expect(el.hasAttribute('data-scrolled'), 'and its mark clears: it does not outlive a scroll range').toBe(false);
    } finally {
      restore();
    }
  });

  it('reopened, a reread that lands with more rows takes the timeline to its new end', async () => {
    const { writes, restore } = standInScroll();
    try {
      const spy = stub(twoEvents());
      const { rerender } = tab();
      await firstEvent();
      rerender(closed());
      await scrollerGone();
      writes.length = 0;
      let land!: (r: LifecycleQueryResult) => void;
      spy.mockReturnValue(new Promise<LifecycleQueryResult>((res) => { land = res; }));
      rerender(opened());
      const scroller = await freshScroller();
      const atReopen = scroller.scrollTop;
      land({ events: [ev({ uid: 'a' }), ev({ uid: 'b', at: T0 + 1_000 }), ev({ uid: 'c', at: T0 + 2_000 })], gaps: [] });
      await waitFor(() => expect(document.querySelectorAll('.htl-event')).toHaveLength(3));
      expect(writes, 'the opening write, then the landing write').toEqual([['htl-scroll', 640], ['htl-scroll', 960]]);
      expect(atReopen, 'at its end when it reopened').toBe(640);
      expect(scroller.scrollTop, 'at the new end').toBe(960);
      expect(scroller.getAttribute('data-scrolled')).toBe('true');
    } finally {
      restore();
    }
  });

  it('after a failed reread, the next reopen opens at its end', async () => {
    const { restore } = standInScroll();
    try {
      const spy = stub(twoEvents());
      const { rerender } = tab();
      await firstEvent();
      rerender(closed());
      await scrollerGone();
      spy.mockRejectedValue(new Error('boom'));
      rerender(opened());
      await screen.findByText(/couldn't read the journal/i);
      expect(scrollerNow(), 'a failed read draws no timeline').toBeNull();
      rerender(closed());
      await waitFor(() => expect(screen.queryByText(/couldn't read the journal/i)).toBeNull());
      spy.mockReturnValue(new Promise<LifecycleQueryResult>(() => {}));
      rerender(opened());
      const again = await freshScroller();
      expect(again.scrollTop, 'at its end').toBe(640);
      expect(again.getAttribute('data-scrolled')).toBe('true');
    } finally {
      restore();
    }
  });

  it('under StrictMode, opening and reopening each write the timeline\'s end once', async () => {
    const { writes, restore } = standInScroll();
    try {
      const spy = stub(twoEvents());
      const { rerender } = render(<StrictMode>{opened()}</StrictMode>);
      await firstEvent();
      expect(writes, 'the first opening writes the end once').toEqual([['htl-scroll', 640]]);
      rerender(<StrictMode>{closed()}</StrictMode>);
      await scrollerGone();
      writes.length = 0;
      spy.mockReturnValue(new Promise<LifecycleQueryResult>(() => {}));
      rerender(<StrictMode>{opened()}</StrictMode>);
      const again = await freshScroller();
      expect(writes, 'the reopening writes the end once').toEqual([['htl-scroll', 640]]);
      expect(again.scrollTop, 'at its end').toBe(640);
    } finally {
      restore();
    }
  });

  it('an empty history that has rows on a reopen opens at their end', async () => {
    const { writes, restore } = standInScroll();
    try {
      const spy = stub({ events: [], gaps: [] });
      const { rerender } = tab();
      await screen.findByText(/No journal/);
      rerender(closed());
      await waitFor(() => expect(screen.queryByText(/No journal/)).toBeNull());
      spy.mockResolvedValue(twoEvents());
      writes.length = 0;
      rerender(opened());
      const scroller = await freshScroller();
      expect(writes, 'one write, to the end').toEqual([['htl-scroll', 640]]);
      expect(scroller.scrollTop, 'at its end').toBe(640);
      expect(scroller.getAttribute('data-scrolled')).toBe('true');
    } finally {
      restore();
    }
  });

  it('renders a gap as a stretch of the timeline with its span, not silence (D6)', async () => {
    stub({ events: [ev()], gaps: [gap({ lostFrom: 4_096, lostTo: 6_656 })] });
    tab();
    await waitFor(() => expect(document.querySelector('.htl-gap')).not.toBeNull());
    const hole = document.querySelector('.htl-gap')!;
    // The journal's gaps are the box's, not this session's (review fix round 1, F1), and its size is the fleet's one
    // size spelling (F5).
    expect(hole.querySelector('.htl-sentence')!.textContent).toBe("Gap in the box's record · 3 kB lost");
    // Its reason and the journal's own line are one tap away, on the same control as an event's.
    open(hole);
    expect(hole.querySelector('.htl-detail')!.textContent).toContain('The journal shrank');
    expect(hole.querySelector('.htl-detail')!.textContent).toContain('generation shrank below its cursor');
  });

  it('an opened event and an opened gap show the exact time in plain view', async () => {
    // Review fix round 1 (F3): a touch or keyboard reader has no hover, so the exact time is drawn once a row is open.
    stub({ events: [ev()], gaps: [gap()] });
    tab();
    await waitFor(() => expect(document.querySelector('.htl-gap')).not.toBeNull());
    const row = document.querySelector('.htl-event')!;
    const hole = document.querySelector('.htl-gap')!;
    open(row);
    open(hole);
    const when = (el: Element): string | null | undefined => el.querySelector('.htl-detail .htl-when')?.textContent;
    // The words module's own `exactWhen` (journal-words.test.ts pins its literal format); a copy of its formatter here
    // would pass whatever the format became.
    expect(when(row)).toBe(exactWhen(T0));
    expect(when(hole)).toBe(exactWhen(T0 + 60_000));
    expect(row.querySelector('.htl-detail .htl-when')!.closest('.sr-only'), 'drawn, not only spoken').toBeNull();
  });

  it('renders an unmodelled act with its preserved token, never a blank cell', async () => {
    stub({ events: [ev({ act: 'unknown', badact: 'quarantine' })], gaps: [] });
    tab();
    expect((await firstEvent()).querySelector('.htl-sentence')!.textContent).toBe('Unmodelled act: quarantine');
  });

  it('says the honest thing for an empty answer', async () => {
    stub({ events: [], gaps: [] });
    tab();
    await waitFor(() => expect(screen.getByText(/no journal rows/i)).toBeInTheDocument());
    expect(screen.getByText(/predates the lifecycle journal/i)).toBeInTheDocument();
  });

  it('names a failed read instead of rendering a confident empty timeline', async () => {
    vi.spyOn(api, 'lifecycle').mockRejectedValue(new Error('not-configured'));
    tab();
    await waitFor(() =>
      expect(screen.getByText(/couldn't read the journal/i)).toBeInTheDocument());
    expect(screen.queryByText(/no journal rows/i)).toBeNull();
  });
});

// THE TIMELINE (desktop polish wave 230; the session overview card design, section 2.8): one plain sentence and a
// short relative time per event at rest, grouped under a day heading; what was observed and declared waits behind
// the event's own control.
describe('the timeline: one sentence per event, grouped by day', () => {
  // 14:30 on 10 Dec 2026, local.
  const NOW = new Date(2026, 11, 10, 14, 30).getTime();
  const at = (d: number, h: number, m = 0): number => new Date(2026, 11, d, h, m).getTime();
  const fakeNow = (): void => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW); };

  it('an event at rest is one sentence and a relative time, the exact time on hover and to a screen reader', async () => {
    fakeNow();
    stub({ events: [ev({ at: NOW - 2 * 3_600_000, outcome: 'refused', refusal: 'tip-unreadable' })], gaps: [] });
    tab();
    const row = await firstEvent();
    expect(row.querySelectorAll('.htl-sentence')).toHaveLength(1);
    expect(row.querySelector('.htl-sentence')!.textContent).toBe('Refused to archive');
    const when = row.querySelector('time.htl-ago')!;
    expect(when.querySelector('[aria-hidden="true"]')!.textContent).toBe('2h ago');
    expect(when.getAttribute('title')).toBe('12:30 · 10 Dec 2026');
    expect(when.querySelector('.sr-only')!.textContent).toBe('12:30 · 10 Dec 2026');
    expect(when.getAttribute('dateTime')).toBe(new Date(NOW - 2 * 3_600_000).toISOString());
    // Nothing else is drawn at rest: no identity cells, no verb, no refusal, until the event is opened.
    expect(row.querySelector('.htl-detail')).toBeNull();
    expect(row.textContent).toBe('Refused to archive2h ago12:30 · 10 Dec 2026');
    expect(row.getAttribute('data-outcome')).toBe('refused');
  });

  it('groups events under a day heading, oldest day first, and a gap sits in its own day', async () => {
    fakeNow();
    stub({
      events: [
        ev({ uid: 'c', at: at(10, 9), act: 'start' }),
        ev({ uid: 'a', at: at(8, 9), act: 'create' }),
        ev({ uid: 'b', at: at(9, 9), act: 'hold' }),
        ev({ uid: 'b2', at: at(9, 10), act: 'release' }),
      ],
      gaps: [gap({ at: at(9, 9, 30) })],
    });
    tab();
    await waitFor(() => expect(document.querySelectorAll('.htl-day')).toHaveLength(3));
    const days = [...document.querySelectorAll('.htl-days > li')].map((day) => ({
      heading: day.querySelector('.htl-day')!.textContent,
      rows: [...day.querySelectorAll('.htl-sentence')].map((s) => s.textContent),
    }));
    expect(days).toEqual([
      { heading: 'Tue 8 Dec', rows: ['Created'] },
      { heading: 'Yesterday', rows: ['Held', "Gap in the box's record · size unknown", 'Released'] },
      { heading: 'Today', rows: ['Started'] },
    ]);
    expect(document.querySelector('.htl-day')!.tagName).toBe('H3');
  });

  it('the same control opens an event and folds it again, and says which it is', async () => {
    stub({ events: [ev()], gaps: [] });
    tab();
    const row = await firstEvent();
    const head = row.querySelector<HTMLButtonElement>('.htl-head')!;
    expect(head.tagName).toBe('BUTTON');
    expect(head.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');
    const detail = row.querySelector('.htl-detail')!;
    expect(head.getAttribute('aria-controls')).toBe(detail.id);
    expect(within(detail as HTMLElement).getByText('ws-archive')).toBeInTheDocument();
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(row.querySelector('.htl-detail')).toBeNull();
  });
});

// The header's overflow menu is gone (desktop polish wave 232): History is a row of the overview card's Overview section,
// a sheet below the desk, opened by its handle.
describe('SessionScreen opens the history from the overview card', () => {
  it('the card\'s History row mounts the tab and it fetches this session', async () => {
    const spy = stub({ events: [], gaps: [] });
    const store = createSessionStore('claude:demo', {
      makeSocket: () => ({ onopen: null, onmessage: null, onclose: null, onerror: null, close() {} }) as unknown as WebSocket,
      api: { prompt: async () => {} },
    });
    act(() => {
      store.getState().apply({ type: 'backlog', uuid: 'u1', events: [], offset: 0, file: '/t.jsonl', missing: false });
    });
    render(<><CommandLayer openNewSession={() => {}} /><SessionScreen id="claude:demo" store={store} /></>);
    fireEvent.click(document.querySelector<HTMLElement>('.chat .overview-handle')!);
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Overview' })).getByRole('button', { name: 'History' }));
    await waitFor(() => expect(spy).toHaveBeenCalledWith('claude:demo'));
  });
});

// THE DEGRADED ROWS. Every row above carries a complete `obs` and `dec`; the
// journal is a RECORD, so a line that lost a field is the ordinary case the
// later rows read against.
describe('a journal row that lost a field still says what it knows', () => {
  it('a line with no readable time shows an em dash and sinks to the END, under its own heading', async () => {
    // `null` is not 0 — 0 is a date. And the sort sends an undated row last
    // rather than first, because a row claiming to predate the session is
    // a worse lie than one admitting it has no time.
    const spy = stub({ events: [ev({ at: null, verb: 'ws-rm' }), ev({ at: T0, verb: 'ws-archive' })], gaps: [] });
    tab();
    await waitFor(() => {
      expect(spy).toHaveBeenCalled();
      const times = [...document.querySelectorAll('.htl-ago [aria-hidden="true"]')].map((n) => n.textContent);
      expect(times, 'the undated row did not sink').toEqual([expect.stringMatching(/ago$/), '—']);
    });
    const headings = [...document.querySelectorAll('.htl-day')].map((h) => h.textContent);
    expect(headings[headings.length - 1]).toBe('No time recorded');
    expect(document.querySelectorAll('.htl-ago .sr-only')[1]!.textContent).toBe('no time recorded');
  });

  it('a row that observed NOTHING says so, rather than leaving the cell empty', async () => {
    // `obs: null` is a real shape — a journal line written by a surface with
    // no cgroup to read. "nothing" is a measurement; an empty cell reads as a
    // rendering bug.
    stub({ events: [ev({ obs: null, dec: null })], gaps: [] });
    tab();
    open(await firstEvent());
    expect(document.querySelector('.htl-obs')!.textContent).toBe('Observednothing');
    expect(document.querySelector('.htl-dec')!.textContent).toBe('Declarednothing');
  });

  it('an observation with no classification says `unclassified`, and omits a pane it has none of', async () => {
    stub({ events: [ev({ obs: { cg: null, cgraw: null, pid: 1, ppid: 0, pane: null, paneWhy: null, tty: false, ssh: null } })], gaps: [] });
    tab();
    open(await firstEvent());
    expect(document.querySelector('.htl-obs')!.textContent).toBe('Observedunclassified');
  });

  it('a declaration with no actor and no reason is just its surface', async () => {
    // Three optional halves on one line, each omitted independently: a
    // trailing ` · ` or ` — ` with nothing after it is the failure this
    // shape prevents.
    stub({ events: [ev({ dec: { surface: 'pwa', actor: null, reason: null, crosspool: null } })], gaps: [] });
    tab();
    open(await firstEvent());
    expect(document.querySelector('.htl-dec')!.textContent).toBe('Declaredpwa');
  });

  it('a refusal this build has a word for is said in words', async () => {
    stub({ events: [ev({ outcome: 'refused', refusal: 'tip-unreadable' })], gaps: [] });
    tab();
    open(await firstEvent());
    const said = document.querySelector('.htl-refusal')?.textContent ?? '';
    expect(said, 'the raw token reached the reader').not.toBe('tip-unreadable');
    expect(said).toMatch(/could not resolve/);
  });

  it("a refusal from another family renders as ITSELF — a grep target beats silence", async () => {
    // `wsaudit`'s tokens have no L0 word here. Rendering nothing would make
    // a refused row look like it refused for no reason at all.
    stub({ events: [ev({ outcome: 'refused', refusal: 'some-token-from-wsaudit' })], gaps: [] });
    tab();
    open(await firstEvent());
    expect(screen.getByText('some-token-from-wsaudit')).toBeInTheDocument();
  });

  it('a row with no refusal renders no refusal cell at all', async () => {
    stub({ events: [ev()], gaps: [] });
    tab();
    open(await firstEvent());
    expect(document.querySelector('.htl-detail')).not.toBeNull();
    expect(document.querySelector('.htl-refusal'),
      'an empty refusal cell is a cell that says something happened').toBeNull();
  });

  it('a row with no uid is still keyed, and renders beside one that has one', async () => {
    // `e.uid ?? i`: a journal line whose uid the box could not read must not
    // collide with another's React key, which is how two rows become one.
    stub({ events: [ev({ uid: null, verb: 'ws-rm' }), ev({ uid: null, verb: 'ws-archive' })], gaps: [] });
    tab();
    await waitFor(() => expect(document.querySelectorAll('.htl-event')).toHaveLength(2));
  });

  it('a read for an EARLIER open cannot render over the newer one', async () => {
    // The `live` flag, and reaching it takes two opens: with `open={false}`
    // the sheet renders nothing at all, so a late answer is invisible either
    // way (measured — deleting the flag leaves a one-open case green). The
    // tab re-fetches on EVERY open, so the real hazard is a slow first read
    // landing after a second has already answered: without the flag it
    // overwrites the newer rows with the older ones.
    const pending: ((r: LifecycleQueryResult) => void)[] = [];
    vi.spyOn(api, 'lifecycle').mockImplementation(() =>
      new Promise<LifecycleQueryResult>((res) => { pending.push(res); }));

    const { rerender } = render(<HistoryTab id="demo-quiet-basin" open onClose={() => {}} />);
    expect(await screen.findByText(/Reading the journal/)).toBeInTheDocument();
    rerender(<HistoryTab id="demo-quiet-basin" open={false} onClose={() => {}} />);
    rerender(<HistoryTab id="demo-quiet-basin" open onClose={() => {}} />);
    await waitFor(() => expect(pending).toHaveLength(2));

    // The SECOND read answers first, with one row; then the first read's
    // answer lands with two.
    await act(async () => { pending[1]!({ events: [ev({ verb: 'ws-archive' })], gaps: [] }); await Promise.resolve(); });
    await waitFor(() => expect(document.querySelectorAll('.htl-event')).toHaveLength(1));

    await act(async () => {
      pending[0]!({ events: [ev({ verb: 'ws-rm' }), ev({ verb: 'ws-reap' })], gaps: [] });
      await Promise.resolve();
    });
    expect(document.querySelectorAll('.htl-event'),
      "an earlier open's answer replaced the newer one").toHaveLength(1);
  });
}, 20_000);
