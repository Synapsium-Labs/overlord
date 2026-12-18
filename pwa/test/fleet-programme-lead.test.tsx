// The fleet list led by programmes (left-panel-programme-first; plan 2026-12-15, Task 6 Step 3). Refined's `FleetScreen`
// draws three sections when the fleet has an open programme: Needs you, Programmes, then the quiet group "Not in a
// programme" with today's project cards. A fleet with no open programme, and Instrument's project mode, draw today's list
// unchanged. Instrument's Status view draws every open programme, the orphaned and second ones too.
//
// Placeholders only: projects `project-a`, `project-b`, `project-c`, programmes `billing`, `search-index`, `port-api`,
// `docs-sweep`, sessions named for their part in the case.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent } from '@testing-library/react';
import { INSTRUMENT, REFINED } from '@overlord/ui';
import type { FleetSession, ProgrammesAnswer, RunSummary, UpdatesView } from '../../shared/api';
import { FleetCards } from '../src/fleet/FleetCards';
import { FleetProgrammesProvider } from '../src/fleet/FleetProgrammes';
import { openCards } from '../src/screens/usePrograms';
import { api, ApiError } from '../src/lib/api';
import { navigate } from '../src/lib/router';
import { resetAcks } from '../src/lib/seen';
import { setSkin } from '../src/lib/skin';
import { PANEL_VIEW_KEY } from '../src/ledgers/panelView';
import { FleetScreen } from '../src/screens/FleetScreen';
import { useProjectsStore, type ProjectsState } from '../src/stores/projects';
import { SKIN_SETS } from '../src/skins';
import { SkinSetProvider } from '../src/skins/frame';
import { GROUP_MODE_KEY } from '../src/skins/instrument/FleetTable';
import { createFleetStore, type FleetStore } from '../src/stores/fleet';
import { renderFleet } from './fleetHost';
import { withRunBinding } from './runBindingFixture';
import { HOUR, MIN, NOW, asking, run, sess } from './rollupFixture';

// The keys the list hands its view hold, recorded around the real hook.
const holdKeys = vi.hoisted((): string[] => []);
vi.mock('../src/fleet/useHoldView', async (load) => {
  const real = await load<typeof import('../src/fleet/useHoldView')>();
  return { useHoldView: (...args: Parameters<typeof real.useHoldView>): void => { holdKeys.push(args[1]); real.useHoldView(...args); } };
});

// The programmes read, counted: `usePrograms`, the hook the fleet screen's read calls, is handed a reader that counts its
// calls and reads through the api as the default does. It counts every caller of the hook on screen that keeps the default
// reader (the Runs board is one), and so measures this wave's read alone only because the fleet screen mounts no other caller
// (last fix round, F4). The console's projects index reads the programmes through the api itself, so it never reaches this count.
const listReads = vi.hoisted((): { calls: number } => ({ calls: 0 }));
vi.mock('../src/screens/usePrograms', async (load) => {
  const real = await load<typeof import('../src/screens/usePrograms')>();
  const counted: typeof real.readProgrammes = (since) => { listReads.calls += 1; return real.readProgrammes(since); };
  return {
    ...real,
    usePrograms: (args: Parameters<typeof real.usePrograms>[0]): ReturnType<typeof real.usePrograms> =>
      real.usePrograms({ ...args, read: args.read ?? counted }),
  };
});

const QUIET = 2 * HOUR;
const noop = (): void => {};
const FOLDED_KEY = 'ccrc.fleet-folded.v1';
const ROLLUP_KEY = 'ccrc.fleet-rollup.v1';

const answer = (): ProgrammesAnswer => ({ ok: true, programmes: [], closedToday: { operator: 0, sweep: 0, coordinator: 0 } });

beforeEach(() => {
  window.localStorage.clear();
  resetAcks();
  holdKeys.length = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.spyOn(api, 'updates').mockReturnValue(new Promise<UpdatesView>(() => {}));
  vi.spyOn(api, 'programmes').mockResolvedValue(answer());
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// — the fleet: parts a case puts together —

interface World { sessions: FleetSession[]; runs: RunSummary[] }
const coordOf = (id: string, project: string, over: Partial<FleetSession> = {}): FleetSession =>
  sess(id, project, { role: 'coordinator', status: 'busy', bucket: 'working', bucketSince: NOW - 4 * HOUR, ...over });
const kidOf = (id: string, project: string, over: Partial<FleetSession> = {}): FleetSession =>
  sess(id, project, { role: 'child', status: 'busy', bucket: 'working', ...over });
const plainOf = (id: string, project: string, over: Partial<FleetSession> = {}): FleetSession =>
  sess(id, project, { status: 'busy', bucket: 'working', ...over });
const moved = (at: number): Partial<RunSummary> => ({ lastMoveAt: at });
const prog = (slug: string, project: string, over: Partial<RunSummary> = {}): Partial<RunSummary> =>
  ({ program: slug, programTitle: slug, project, ...over });

/** `billing`: its coordinator and a worker on project-a, a worker far away on project-b. */
const billing = (workerAsks = false): World => ({
  sessions: [
    coordOf('coord-a', 'project-a'),
    kidOf('bill-1', 'project-a', workerAsks ? asking({ role: 'child' }) : {}),
    kidOf('bill-far', 'project-b'),
  ],
  runs: [
    run(1, 'coord-a', 'bill-1', { ...prog('billing', 'project-a'), wave: 1, waveOf: 4, ...moved(NOW - MIN) }),
    run(2, 'coord-a', 'bill-far', { ...prog('billing', 'project-b'), wave: 2, waveOf: 4, ...moved(NOW - MIN) }),
  ],
});
/** `port-api`: moving, on project-b. */
const portApi = (): World => ({
  sessions: [coordOf('coord-p', 'project-b'), kidOf('port-1', 'project-b')],
  runs: [run(3, 'coord-p', 'port-1', { ...prog('port-api', 'project-b'), ...moved(NOW - 2 * MIN) })],
});
/** `search-index`: stalled, three hours without a move. */
const stalled = (): World => ({
  sessions: [coordOf('coord-s', 'project-a'), kidOf('si-1', 'project-a')],
  runs: [run(4, 'coord-s', 'si-1', { ...prog('search-index', 'project-a'), ...moved(NOW - 3 * HOUR) })],
});
/** `docs-sweep`: its coordinator is in no row of the fleet, so the programme has no box. */
const orphan = (gone = false): World => ({
  sessions: [kidOf('sweep-1', 'project-b')],
  runs: [run(5, 'coord-missing', 'sweep-1', {
    ...prog('docs-sweep', 'project-b'), ...moved(NOW - MIN), ...(gone ? { coordinatorGone: true } : {}),
  })],
});
const plainC = (): World => ({ sessions: [plainOf('plain-c', 'project-c')], runs: [] });
const plainAsk = (): World => ({ sessions: [plainOf('plain-ask', 'project-c', asking())], runs: [] });

const join = (...parts: World[]): World => {
  const runs = parts.flatMap((p) => p.runs);
  return { sessions: withRunBinding(parts.flatMap((p) => p.sessions), runs), runs };
};

const newStore = (): FleetStore => createFleetStore({
  makeSocket: () => ({ onopen: null, onmessage: null, onclose: null, onerror: null, close(): void {} }) as unknown as WebSocket,
});
const frames = (w: World) =>
  ({ conn: 'open' as const, fleetFrameSeen: true, runsFrameSeen: true, runs: w.runs, sessions: w.sessions, stallQuietMs: QUIET });

function mountRefined(w: World, selectedId: string | null = null): FleetStore {
  act(() => setSkin(REFINED));
  const store = newStore();
  store.setState(frames(w));
  renderFleet(<FleetScreen store={store} selectedId={selectedId} />, store);
  return store;
}

function mountInstrument(w: World, mode: 'status' | 'project' = 'status'): FleetStore {
  window.localStorage.setItem(GROUP_MODE_KEY, mode);
  act(() => setSkin(INSTRUMENT));
  const store = newStore();
  store.setState(frames(w));
  // The skin's own list part, as the frame places it: `FleetScreen` draws `FleetTable` where Refined draws the cards.
  renderFleet(
    <SkinSetProvider set={SKIN_SETS[INSTRUMENT]}><FleetScreen store={store} runsLine={false} /></SkinSetProvider>, store);
  return store;
}

const settle = async (): Promise<void> => { await act(async () => { await Promise.resolve(); await Promise.resolve(); }); };

// — reading the list —

const list = (): HTMLElement => document.querySelector<HTMLElement>('.fleet-list')!;
const heads = (): string[] => [...document.querySelectorAll('.fleet-lead-head')].map((h) =>
  `${h.querySelector('.fleet-lead-word')?.textContent ?? ''}${h.querySelector('.fleet-lead-count')?.textContent ?? ''}`);
const lead = (id: 'attention' | 'programmes' | 'no-programme'): HTMLElement | null =>
  document.querySelector<HTMLElement>(`section.fleet-lead[data-lead="${id}"]`);
const headOf = (id: 'attention' | 'programmes' | 'no-programme'): HTMLElement => lead(id)!.querySelector<HTMLElement>('.fleet-lead-head')!;
const labels = (root: ParentNode): string[] => [...root.querySelectorAll('.sess-line .sess-label')].map((e) => e.textContent ?? '');
const titles = (root: ParentNode): string[] => [...root.querySelectorAll('.pg-title')].map((e) => e.textContent ?? '');
const stored = (key: string): unknown => JSON.parse(window.localStorage.getItem(key) ?? 'null');

describe('the list led by programmes (Refined)', () => {
  it('no programme: today\'s cards, byte for byte', () => {
    const w = join(plainC(), plainAsk());
    const store = newStore();
    store.setState(frames(w));
    renderFleet(<FleetCards selectedId={null} onOpen={noop} />, store);
    // What this case guards (last fix round, F7): no lead section is drawn, every child is a project card, and the view
    // hold's key has no lead segment. Both renders sit under no programmes context, so they take the same branch and the
    // markup equality below cannot go red on its own; it only records that the two read the same.
    expect(document.querySelector('.fleet-lead')).toBeNull();
    const byDefault = list().innerHTML;
    cleanup();
    renderFleet(<FleetCards selectedId={null} onOpen={noop} lead="projects" />, store);
    expect(list().innerHTML).toBe(byDefault);
    // Every direct child is a project card (or the section of projects with no sessions), as before.
    expect([...list().children].every((c) => c.matches('section.proj-card, section.fleet-no-sessions'))).toBe(true);
    // The view hold's key is today's: the cards' own parts, with no lead segment.
    expect(holdKeys.at(-1)).toBe('project-c:2');
  });

  it('lead="projects" over a fleet with an open programme is today\'s list: the box sits inside its project card', () => {
    const w = join(billing(), plainC());
    const store = newStore();
    store.setState(frames(w));
    // Under the screen's context with the open programme's card, so the panel itself would lead with programmes: only the
    // `lead` prop keeps the list by project (mutation M4).
    const cards = openCards(w.runs.filter((r) => r.closedAt === null), null);
    expect(cards.length).toBe(1);
    renderFleet(
      <FleetProgrammesProvider answer={null} cards={cards}><FleetCards selectedId={null} onOpen={noop} lead="projects" /></FleetProgrammesProvider>,
      store);
    expect(document.querySelector('.fleet-lead')).toBeNull();
    expect(document.querySelector('section.proj-card section.pg-box')).not.toBeNull();
    expect(holdKeys.at(-1)).not.toContain('#lead:');
  });

  it('group order: Needs you, Programmes, then the quiet group', () => {
    mountRefined(join(billing(true), portApi(), stalled(), plainC(), plainAsk()));
    expect(heads()).toEqual(['Needs you · 2', 'Programmes · 2', 'Not in a programme · 1']);
    expect([...list().children].map((c) => c.getAttribute('data-lead'))).toEqual(['attention', 'programmes', 'no-programme']);
    // Needs you holds its programme, then the lone asking row with its project named.
    expect(titles(lead('attention')!)).toEqual(['billing']);
    expect(lead('attention')!.querySelector('.fleet-lone-project')?.textContent).toBe('project-c');
    expect(labels(lead('attention')!).at(-1)).toBe('plain-ask');
  });

  it('Needs you is held open: its head is aria-disabled and says why in words', () => {
    mountRefined(join(billing(true), portApi()));
    const head = headOf('attention');
    expect(head.getAttribute('aria-disabled')).toBe('true');
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(head.textContent).toContain('held open: a question here is waiting on you');
    fireEvent.click(head);
    expect(headOf('attention').getAttribute('aria-expanded')).toBe('true');
    expect(window.localStorage.getItem(FOLDED_KEY)).toBeNull();
  });

  it('stalled is a programme, not Needs you', () => {
    mountRefined(join(billing(false), stalled()));
    expect(lead('attention')).toBeNull();
    expect(titles(lead('programmes')!)).toEqual(['search-index', 'billing']);
    expect(lead('programmes')!.querySelector('section.pg-box[data-state="stalled"] .pg-title')?.textContent).toBe('search-index');
  });

  it('a stalled programme shows through a closed Programmes fold', () => {
    window.localStorage.setItem(FOLDED_KEY, JSON.stringify(['::programmes']));
    mountRefined(join(billing(false), stalled(), portApi()));
    expect(heads()).toEqual(['Programmes · 3', 'Not in a programme · 0']);
    expect(headOf('programmes').getAttribute('aria-expanded')).toBe('false');
    // The count stays the group's; the stalled programme is still drawn and the moving ones are not.
    expect(titles(lead('programmes')!)).toEqual(['search-index']);
    // Opening it (the stored key removed) draws all three.
    fireEvent.click(headOf('programmes'));
    expect(headOf('programmes').getAttribute('aria-expanded')).toBe('true');
    expect(titles(lead('programmes')!).sort()).toEqual(['billing', 'port-api', 'search-index']);
    expect(stored(FOLDED_KEY)).toEqual([]);
  });

  it('an asking row is in Needs you', () => {
    mountRefined(join(billing(false), plainAsk(), plainC()));
    expect(labels(lead('attention')!)).toEqual(['plain-ask']);
    expect(lead('attention')!.querySelector('.fleet-lone-project')?.textContent).toBe('project-c');
    // Not a second time in the quiet group, which draws the rest of the project's rows.
    fireEvent.click(headOf('no-programme'));
    expect(labels(lead('no-programme')!)).toEqual(['plain-c']);
  });

  it('a far worker is drawn once', () => {
    // The tray open, so the far member is a row and not only a count.
    window.localStorage.setItem(ROLLUP_KEY, JSON.stringify({ projects: {}, openChildren: ['coord-a'] }));
    mountRefined(join(billing(false), plainC()));
    fireEvent.click(headOf('no-programme'));
    const all = labels(document);
    expect(all.filter((l) => l === 'bill-far')).toHaveLength(1);
    expect(all.filter((l) => l === 'bill-1')).toHaveLength(1);
    expect(all.filter((l) => l === 'coord-a')).toHaveLength(1);
    expect(labels(lead('programmes')!)).toEqual(['coord-a', 'bill-1', 'bill-far']);
    // Its own card on project-b is left with nothing to draw.
    expect(lead('no-programme')!.querySelector('.proj-card-name')?.textContent).toBe('project-c');
  });

  it('an orphaned programme has a row', () => {
    mountRefined(join(orphan(), plainC()));
    const box = lead('programmes')!.querySelector<HTMLElement>('section.pg-box[data-kind="orphan"]')!;
    expect(box.querySelector('.pg-title')?.textContent).toBe('docs-sweep');
    expect(box.querySelector('.pg-coordwords')?.textContent).toBe('coordinated by coord-missing');
    // The server's verdict says gone.
    cleanup();
    mountRefined(join(orphan(true), plainC()));
    expect(lead('programmes')!.querySelector('.pg-coordwords')?.textContent).toBe('coordinator gone');
  });

  it('the quiet group starts closed and remembers', () => {
    mountRefined(join(portApi(), plainC()));
    expect(headOf('no-programme').getAttribute('aria-expanded')).toBe('false');
    expect(document.querySelector('section.proj-card .sess-line')).toBeNull();
    fireEvent.click(headOf('no-programme'));
    expect(headOf('no-programme').getAttribute('aria-expanded')).toBe('true');
    expect(labels(lead('no-programme')!)).toEqual(['plain-c']);
    expect(stored(FOLDED_KEY)).toContain('::no-programme');
    // A fresh mount reads the stored fold: open.
    cleanup();
    mountRefined(join(portApi(), plainC()));
    expect(headOf('no-programme').getAttribute('aria-expanded')).toBe('true');
    expect(labels(lead('no-programme')!)).toEqual(['plain-c']);
    // Closing it again removes the key.
    fireEvent.click(headOf('no-programme'));
    expect(stored(FOLDED_KEY)).not.toContain('::no-programme');
  });

  it('the open session holds the quiet group open', () => {
    // A row in the rest.
    mountRefined(join(portApi(), plainC()), 'plain-c');
    expect(headOf('no-programme').getAttribute('aria-expanded')).toBe('true');
    expect(labels(lead('no-programme')!)).toEqual(['plain-c']);
    // Held, so a tap changes nothing and stores nothing.
    expect(headOf('no-programme').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(headOf('no-programme'));
    expect(headOf('no-programme').getAttribute('aria-expanded')).toBe('true');
    expect(stored(FOLDED_KEY)).toBeNull();
    cleanup();
    // A row in a rest card's Released fold.
    const released = { runId: 9, program: 'old-run', programTitle: null, claimedBy: 'coord-z', closedAt: 9, child: false };
    const rel = { sessions: [plainOf('rel-1', 'project-c', { bucket: 'idle', status: 'idle', releasedFrom: released })], runs: [] };
    mountRefined(join(portApi(), plainC(), rel), 'rel-1');
    expect(headOf('no-programme').getAttribute('aria-expanded')).toBe('true');
    // Not held: the quiet group stays closed.
    cleanup();
    mountRefined(join(portApi(), plainC(), rel), null);
    expect(headOf('no-programme').getAttribute('aria-expanded')).toBe('false');
  });

  it('the view hold: the key carries the lead segment only when programmes lead, and moves with what they draw', () => {
    const store = mountRefined(join(billing(false), plainC()));
    const key = holdKeys.at(-1)!;
    expect(key).toMatch(/\|#lead:needs=\+0;programmes=open:billing\/\d+;rest=closed$/);
    // A programme that appears changes the key, so the hold records the view before it commits.
    const before = holdKeys.length;
    const next = join(billing(false), portApi(), plainC());
    act(() => { store.setState({ runs: next.runs, sessions: next.sessions }); });
    expect(holdKeys.length).toBeGreaterThan(before);
    // (the one that moved longer ago first: `programmeOrder`)
    expect(holdKeys.at(-1)).toMatch(/programmes=open:port-api\/\d+,billing\/\d+;rest=closed$/);
    // An asking row moves a programme to Needs you: the key says so.
    const asks = join(billing(true), portApi(), plainC());
    act(() => { store.setState({ runs: asks.runs, sessions: asks.sessions }); });
    expect(holdKeys.at(-1)).toMatch(/\|#lead:needs=billing\/\d+\+0;programmes=open:port-api\/\d+;rest=closed$/);
    // The quiet group opened is in the key.
    fireEvent.click(headOf('no-programme'));
    expect(holdKeys.at(-1)).toMatch(/;rest=open$/);
  });

  it('the view hold with no open programme is today\'s key, with no lead segment', () => {
    mountRefined(join(plainC()));
    expect(holdKeys.at(-1)).toBe('project-c:1');
  });

  it('keyboard order is the document order, with no tab index added', () => {
    mountRefined(join(billing(true), portApi(), plainAsk(), plainC()));
    const order = (): string[] => [...list().querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .map((el): string => {
        const head = el.closest('.fleet-lead-head');
        if (head !== null) return `head:${head.closest('section.fleet-lead')?.getAttribute('data-lead')}`;
        if (el.matches('.pg-title-door')) return `title:${el.textContent}`;
        if (el.matches('.proj-children-toggle')) return 'toggle';
        const line = el.closest('.sess-line');
        return line === null ? 'other' : `row:${line.querySelector('.sess-label')?.textContent}`;
      }).filter((n, i, all) => n !== all[i - 1]);
    const named = order();
    expect(named).toEqual([
      'head:attention',
      'title:billing', 'row:coord-a', 'row:bill-1', 'toggle',
      'row:plain-ask',
      'head:programmes',
      'title:port-api', 'row:coord-p', 'row:port-1',
      'head:no-programme',
    ]);
    // Opened, the quiet group's cards follow its head, then the programmes' controls are all behind us.
    fireEvent.click(headOf('no-programme'));
    const opened = order();
    expect(opened.slice(0, named.length)).toEqual(named);
    expect(opened.slice(named.length)).toContain('row:plain-c');
    // Nothing the lead adds takes a tab index of its own.
    expect(list().querySelectorAll('.fleet-lead-head[tabindex], .fleet-lone[tabindex], section.pg-box[tabindex]')).toHaveLength(0);
  });

  it('a led programme\'s opened tray survives a new frame: the reset reads the box\'s head too, not only the quiet group\'s cards', () => {
    const w = join(billing(true), plainC());
    const store = mountRefined(w);
    const toggle = (): HTMLElement => document.querySelector<HTMLElement>('section.pg-box .proj-children-toggle')!;
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect((stored(ROLLUP_KEY) as { openChildren: string[] }).openChildren).toContain('coord-a');
    // A fresh frame that changes nothing about the programme: every row a new object, and one more session elsewhere, so the
    // reset (which runs when the fleet's ids or a card's class move) reads the fleet again.
    const next = join(billing(true), plainC(), { sessions: [plainOf('plain-new', 'project-c')], runs: [] });
    act(() => { store.setState({ ...frames(next), sessions: next.sessions.map((s) => ({ ...s })), runs: next.runs.map((r) => ({ ...r })) }); });
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect((stored(ROLLUP_KEY) as { openChildren: string[] }).openChildren).toContain('coord-a');
  });
});

// Fix round 1, F1: a programme with no box stalls at its own threshold, with no frame. The clock wakes at each open
// programme's boundary beside the boxes' own, so a closed Programmes fold draws it the moment it stalls.
describe('a programme stalls at its own threshold (Refined, closed Programmes fold)', () => {
  const timers = (): void => {
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(NOW);
  };
  const past = (ms: number): void => { act(() => { vi.advanceTimersByTime(ms); }); };

  it("a coordinator's second programme older than its lead is drawn once it crosses its own threshold", () => {
    timers();
    window.localStorage.setItem(FOLDED_KEY, JSON.stringify(['::programmes']));
    // `coord-p` leads `port-api` (two work runs, moving), and also coordinates `docs-sweep` (one), whose last move is 100
    // minutes old: its threshold (20 minutes ahead) falls before the lead's, which the box's wake names.
    const w = join(portApi(), {
      sessions: [kidOf('port-2', 'project-b'), kidOf('sweep-p', 'project-b')],
      runs: [
        run(7, 'coord-p', 'port-2', { ...prog('port-api', 'project-b'), ...moved(NOW - 2 * MIN) }),
        run(6, 'coord-p', 'sweep-p', { ...prog('docs-sweep', 'project-b'), ...moved(NOW - 100 * MIN) }),
      ],
    });
    mountRefined(w);
    expect(headOf('programmes').getAttribute('aria-expanded')).toBe('false');
    expect(titles(lead('programmes')!)).toEqual([]);
    past(19 * MIN);
    expect(titles(lead('programmes')!)).toEqual([]);
    past(2 * MIN);
    expect(titles(lead('programmes')!)).toEqual(['docs-sweep']);
    expect(lead('programmes')!.querySelector('section.pg-box')?.getAttribute('data-state')).toBe('stalled');
  });

  it('an orphan whose runs have no claimant is drawn once it crosses its own threshold', () => {
    timers();
    window.localStorage.setItem(FOLDED_KEY, JSON.stringify(['::programmes']));
    const w = join(portApi(), {
      sessions: [kidOf('sweep-1', 'project-b')],
      runs: [run(5, 'coord-missing', 'sweep-1', { ...prog('docs-sweep', 'project-b'), ...moved(NOW - 100 * MIN), claimedBy: null })],
    });
    mountRefined(w);
    expect(titles(lead('programmes')!)).toEqual([]);
    past(19 * MIN);
    expect(titles(lead('programmes')!)).toEqual([]);
    past(2 * MIN);
    expect(titles(lead('programmes')!)).toEqual(['docs-sweep']);
    expect(lead('programmes')!.querySelector('section.pg-box')?.getAttribute('data-state')).toBe('stalled');
  });
});

// Review A1: an older server still sends open runs, so the list leads with programmes from the runs frame alone. Its runs carry
// no `lastMoveAt` and no `coordinatorGone`, it sends no stall quiet time, and it has no programmes read (a 404). The screen
// mounts its real read, so this is the path the app takes, and the older-server render cases (which mock the read away) do not.
describe("an older server's open runs draw the programme-led list", () => {
  it('leads with programmes from the runs frame, the box drawing its frame waves, with no programmes read', async () => {
    vi.spyOn(api, 'programmes').mockRejectedValue(new ApiError(404, { ok: false }));
    const w = join({
      sessions: [coordOf('coord-a', 'project-a'), kidOf('bill-1', 'project-a')],
      runs: [run(1, 'coord-a', 'bill-1', { ...prog('billing', 'project-a'), wave: 2, waveOf: 4 })],
    }, {
      sessions: [kidOf('sweep-1', 'project-b')],
      runs: [run(2, 'coord-missing', 'sweep-1', { ...prog('docs-sweep', 'project-b'), wave: 1, waveOf: 3 })],
    }, plainC());
    // What an older server omits from a run (`RunSummary`'s optional fields), and from the frame.
    for (const r of w.runs) {
      expect(r.lastMoveAt).toBeUndefined();
      expect(r.coordinatorGone).toBeUndefined();
    }
    act(() => setSkin(REFINED));
    const store = newStore();
    store.setState({ ...frames(w), stallQuietMs: null });
    renderFleet(<FleetScreen store={store} selectedId={null} />, store);
    await settle();
    // The orphan draws no row, so its worker stays in the quiet group beside the plain session.
    expect(heads()).toEqual(['Programmes · 2', 'Not in a programme · 2']);
    expect(titles(lead('programmes')!).sort()).toEqual(['billing', 'docs-sweep']);
    // The led box draws its coordinator, its worker and the frame's waves (no read, so no bar of the read's).
    const box = lead('programmes')!.querySelector<HTMLElement>('section.pg-box[data-hue]:not([data-kind])')!;
    expect(box.querySelector('.pg-title')?.textContent).toBe('billing');
    expect(box.querySelector('.pg-count')?.textContent).toBe('2/4 waves');
    expect(box.getAttribute('data-state')).toBe('moving');
    expect(labels(box)).toEqual(['coord-a', 'bill-1']);
    // The orphan reads the frame's waves too, and no server verdict, so its coordinator is named, never "gone".
    const orphanBox = lead('programmes')!.querySelector<HTMLElement>('section.pg-box[data-kind="orphan"]')!;
    expect(orphanBox.querySelector('.pg-count')?.textContent).toBe('1/3 waves');
    expect(orphanBox.querySelector('.pg-coordwords')?.textContent).toBe('coordinated by coord-missing');
  });
});

describe('Instrument keeps its own list', () => {
  it('Instrument project mode stays by project', () => {
    mountInstrument(join(billing(false), portApi(), plainC()), 'project');
    expect(document.querySelector('.fleet-lead')).toBeNull();
    expect(document.querySelector('.ins-table[data-mode="project"] section.proj-card section.pg-box')).not.toBeNull();
    expect([...document.querySelectorAll('section.proj-card .proj-card-name')].map((e) => e.textContent))
      .toEqual(expect.arrayContaining(['project-a', 'project-b', 'project-c']));
  });

  it('an orphaned programme draws in the Status view', () => {
    mountInstrument(join(orphan(), plainC()), 'status');
    const group = document.querySelector<HTMLElement>('section[data-status-group="programmes"]')!;
    expect(group.querySelector('.pg-title')?.textContent).toBe('docs-sweep');
    expect(group.querySelector('.pg-coordwords')?.textContent).toBe('coordinated by coord-missing');
    expect(group.querySelector('.ins-group-count')?.textContent).toBe(' · 1');
  });

  // Fix round 1, F2 (call 5885): the never-hide rule binds Instrument's Status view too. Its Programmes group, closed, still
  // draws a stalled box, a stalled orphan and a programme that draws the open session, and nothing else.
  describe('a closed Programmes group (fix round 1, F2)', () => {
    const closedWorld = (): World => join(billing(false), portApi(), stalled(), {
      sessions: [kidOf('sweep-1', 'project-b')],
      runs: [run(5, 'coord-missing', 'sweep-1', { ...prog('docs-sweep', 'project-b'), ...moved(NOW - 3 * HOUR) })],
    }, {
      sessions: [kidOf('quiet-1', 'project-c')],
      runs: [run(7, 'coord-quiet', 'quiet-1', { ...prog('billing-docs', 'project-c'), ...moved(NOW - MIN) })],
    });
    const group = (): HTMLElement => document.querySelector<HTMLElement>('section[data-status-group="programmes"]')!;
    const closeIt = (): void => { window.localStorage.setItem(FOLDED_KEY, JSON.stringify(['status::programmes'])); };
    afterEach(() => { act(() => navigate('/')); });

    it('draws a stalled box and a stalled orphan, and no moving programme', () => {
      closeIt();
      mountInstrument(closedWorld(), 'status');
      expect(group().querySelector('.ins-group-head')?.getAttribute('aria-expanded')).toBe('false');
      expect(titles(group()).sort()).toEqual(['docs-sweep', 'search-index']);
      expect(group().querySelector('section.pg-box[data-state="stalled"]')).not.toBeNull();
      // The count stays the whole group's: four programmes, two drawn.
      expect(group().querySelector('.ins-group-count')?.textContent).toBe(' · 5');
      // Opening it (the stored key removed) draws every programme.
      fireEvent.click(group().querySelector<HTMLElement>('.ins-group-head')!);
      expect(titles(group()).sort()).toEqual(['billing', 'billing-docs', 'docs-sweep', 'port-api', 'search-index']);
    });

    it('draws the programme that draws the open session, though it moves', () => {
      closeIt();
      act(() => navigate('/s/bill-1'));
      mountInstrument(closedWorld(), 'status');
      expect(titles(group()).sort()).toEqual(['billing', 'docs-sweep', 'search-index']);
    });

    it('draws the gone box of the open dead coordinator, though its worker asks and it moves (wave 270, K1)', () => {
      // Review 6283 F1: the panel ranks billing in Needs you for bill-1's ask, so its kept set is empty, while the gone box
      // sits in Programmes, moving, and draws the open coordinator. A closed fold still draws that box.
      const b = billing(true);
      const sessions = b.sessions.map((s) => (s.id === 'coord-a'
        ? { ...s, status: 'dead' as const, presence: 'dead' as const, bucket: 'dead' as const, lifecycle: 'orphan' as const } : s));
      closeIt();
      act(() => navigate('/s/coord-a'));
      mountInstrument(join({ sessions, runs: b.runs }, portApi(), plainC()), 'status');
      expect(group().querySelector('.ins-group-head')?.getAttribute('aria-expanded')).toBe('false');
      expect(titles(group())).toEqual(['billing']);
      expect(labels(group())).toContain('coord-a');
      expect(group().querySelector('.ins-group-count')?.textContent).toBe(' · 2');
    });
  });

  it('a second programme draws in the Status view beside its box', () => {
    const second: World = {
      sessions: [kidOf('sweep-2', 'project-b')],
      runs: [run(6, 'coord-a', 'sweep-2', { ...prog('docs-sweep', 'project-b'), ...moved(NOW - MIN) })],
    };
    mountInstrument(join(billing(false), second), 'status');
    const group = document.querySelector<HTMLElement>('section[data-status-group="programmes"]')!;
    expect(titles(group).sort()).toEqual(['billing', 'docs-sweep']);
    expect(group.textContent).toContain('coordinated by coord-a, under billing');
  });
});

describe('one programmes read in each skin and mode', () => {
  it.each([
    ['Refined', (w: World) => { mountRefined(w); }],
    ['Instrument Status', (w: World) => { mountInstrument(w, 'status'); }],
    ['Instrument project', (w: World) => { mountInstrument(w, 'project'); }],
  ] as const)('%s: one call on mount, never one per programme', async (_name, mount) => {
    // The hook's default-reader calls (`listReads`, above), which on the fleet screen are this wave's read alone; the console's
    // projects index also reads the programmes, through the api, uncounted.
    listReads.calls = 0;
    mount(join(billing(false), portApi(), stalled(), orphan(), plainC()));
    await settle();
    expect(listReads.calls).toBe(1);
    cleanup();
  });
});

// The read wraps the side panel, never its fallback (last fix round, F1). The panel draws its fallback bare while the console
// index is pending or failed, and inside its view switch once the index answers: two places in its tree, so the fallback
// remounts when the index answers. Each case mounts with the index pending, moves it to one state, and counts this wave's
// read at one. The read put back inside the fallback reads twice on the repositories case.
describe('one programmes read through every state of the side panel (last fix round, F1)', () => {
  const index = (products: ProjectsState['products']): void => {
    act(() => useProjectsStore.setState({ products, programmes: { state: 'answered', value: [], at: 1 }, portfolio: { state: 'absent' } }));
  };
  const pending = (): void => {
    useProjectsStore.setState({ products: { state: 'loading' }, programmes: { state: 'loading' }, portfolio: { state: 'loading' } });
  };
  const ANSWERED: ProjectsState['products'] = { state: 'answered', value: { ok: true, products: [], unassigned: [] }, at: 1 };
  const pressed = (): string | null =>
    document.querySelector('.panel-view [aria-pressed="true"]')?.getAttribute('data-panel-view') ?? null;
  beforeEach(pending);
  afterEach(pending);

  it.each([
    ['index pending', null, null, null, true],
    ['answered, tree view', ANSWERED, null, 'projects', false],
    ['answered, repositories view', ANSWERED, 'repositories', 'repositories', true],
    ['failed', { state: 'unmeasured', error: 'down' }, null, null, true],
  ] as const)('%s: one call', async (_name, to, stored, view, listDrawn) => {
    if (stored !== null) window.localStorage.setItem(PANEL_VIEW_KEY, stored);
    listReads.calls = 0;
    mountRefined(join(billing(false), portApi(), stalled(), orphan(), plainC()));
    await settle();
    if (to !== null) index(to as ProjectsState['products']);
    await settle();
    // The state was reached: the switch shows only once the index answered, and the list is drawn unless the tree is.
    expect(pressed()).toBe(view);
    expect(document.querySelector('section.fleet-lead') !== null).toBe(listDrawn);
    expect(listReads.calls).toBe(1);
  });
});
