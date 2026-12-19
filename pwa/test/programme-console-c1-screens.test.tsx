// Programme console C1 (design 2026-12-15 §5.1, §5.2, §5.6, §6 call 12): the side panel's project tree and its switch, the
// project page, the landing and the Runs board's stalled filter, drawn against the test's own stores. Neutral names only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { ProductProgrammeWire, ProductWire, ProductsAnswer } from '../../shared/products';
import { api } from '../src/lib/api';
import { FleetChromeProvider } from '../src/fleet/FleetChrome';
import { FleetFlows } from '../src/fleet/FleetFlows';
import { SidePanelList } from '../src/ledgers/SidePanelList';
import { ProjectScreen } from '../src/ledgers/ProjectScreen';
import { ProjectsLanding } from '../src/ledgers/ProjectsLandingRoute';
import { ProgrammeScreen } from '../src/ledgers/ProgrammeScreen';
import { baseCommands } from '../src/command/commands';
import { available, type CommandContext } from '../src/command/registry';
import { LAST_PROGRAMME_KEY } from '../src/ledgers/lastProgramme';
import { PANEL_VIEW_KEY } from '../src/ledgers/panelView';
import { useProjectsStore } from '../src/stores/projects';
import { createFleetStore, type FleetStore } from '../src/stores/fleet';
import { fleetSession } from './fleetFixture';
import { itemView, runRow, waitingView } from './ledgersFixture';

const makeSocket = (): WebSocket => ({ close() {}, set onopen(_v: unknown) {}, set onmessage(_v: unknown) {}, set onclose(_v: unknown) {}, set onerror(_v: unknown) {} }) as unknown as WebSocket;
const wire = (slug: string, over: Partial<ProductProgrammeWire> = {}): ProductProgrammeWire =>
  ({ slug, title: `Programme ${slug}`, state: 'active', homeProject: null, ...over });
const product = (id: number, name: string, repositories: string[], programmes: ProductProgrammeWire[]): ProductWire => ({
  id, name, createdAt: 0, repositories, programmes, poolOf: repositories[0] ?? null, trackerOf: null,
  counts: { repositories: repositories.length, programmes: programmes.length, liveProgrammes: programmes.length, openRuns: 0 },
});
const ANSWER: ProductsAnswer = {
  ok: true,
  products: [product(1, 'Product A', ['project-a', 'project-b'], [wire('prog-a', {repositories: ['project-a']}), wire('prog-b')]), product(2, 'Product B', ['project-c'], [])],
  unassigned: [wire('prog-c')],
};
const SESSIONS = [
  fleetSession({ id: 'lane-a-project-a', project: 'project-a' }),
  fleetSession({ id: 'lane-b-project-a-w1', project: 'project-a', openRun: { id: 11, state: 'working', claimedBy: 'lane-a-project-a' } }),
  fleetSession({ id: 'lane-c-project-b', project: 'project-b' }),
];
const RUNS = [runRow({ id: 11, program: 'prog-a', claimedBy: 'lane-a-project-a', sessionId: 'lane-b-project-a-w1' })];

/** The index as answered, its reads parked so no poll overwrites it. */
function answerIndex(products: ProductsAnswer | null): void {
  act(() => useProjectsStore.setState({
    products: products === null ? { state: 'absent' } : { state: 'answered', value: products, at: 1 },
    programmes: { state: 'answered', value: [], at: 1 },
    portfolio: { state: 'absent' },
  }));
}

function mount(ui: ReactNode | ((store: FleetStore) => ReactNode)): FleetStore {
  const store = createFleetStore({ makeSocket });
  act(() => store.setState({
    conn: 'open', fleetFrameSeen: true, runsFrameSeen: true, sessions: SESSIONS, runs: RUNS,
    waiting: waitingView({ items: [itemView({ program: 'prog-a', neededBy: 'blocking' })] }),
  }));
  render(<FleetChromeProvider store={store}>{typeof ui === 'function' ? ui(store) : ui}<FleetFlows /></FleetChromeProvider>);
  return store;
}

beforeEach(() => {
  window.localStorage.clear();
  const never = () => new Promise<never>(() => {});
  vi.spyOn(api, 'products').mockImplementation(never);
  vi.spyOn(api, 'programmes').mockImplementation(never);
  vi.spyOn(api, 'portfolio').mockImplementation(never);
  vi.spyOn(api, 'accounts').mockImplementation(never);
  vi.spyOn(api, 'fleetHealth').mockImplementation(never);
  vi.spyOn(api, 'updates').mockImplementation(never);
  vi.spyOn(api, 'projects').mockResolvedValue({ roots: [], projects: [] });
  useProjectsStore.setState({ products: { state: 'loading' }, programmes: { state: 'loading' }, portfolio: { state: 'loading' } });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('the side panel (D-9811)', () => {
  it('draws the list it drew before while the index has not answered, and on a server without it', () => {
    mount(<SidePanelList selectedId={null} onOpen={() => {}} fallback={<p>repository cards</p>} />);
    expect(screen.getByText('repository cards')).toBeTruthy();
    answerIndex(null);
    expect(screen.getByText('repository cards')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Side panel' })).toBeNull();
  });

  it('draws the tree once the index answers: Unassigned first with Assign, then each project, its programmes and sessions', () => {
    mount(<SidePanelList selectedId={null} onOpen={() => {}} fallback={<p>repository cards</p>} />);
    answerIndex(ANSWER);
    expect(screen.queryByText('repository cards')).toBeNull();
    const groups = [...document.querySelectorAll('section.pt-project')].map((s) => s.getAttribute('data-project'));
    expect(groups).toEqual(['unassigned', 'product:1', 'product:2']);
    const unassigned = document.querySelector('section[data-project="unassigned"]') as HTMLElement;
    expect(within(unassigned).getByRole('combobox', { name: /Assign to a project: prog-c/ })).toBeTruthy();
    const a = document.querySelector('section[data-project="product:1"]') as HTMLElement;
    expect(within(a).getByRole('link', { name: 'Product A' }).getAttribute('href')).toBe('/projects/1');
    expect(within(a).queryByText('2 repositories')).toBeNull();
    const progA = a.querySelector('li[data-programme="prog-a"]') as HTMLElement;
    expect(progA.getAttribute('data-blocking')).toBe('true');
    expect(within(progA).getByRole('link', { name: 'Programme prog-a overview' }).getAttribute('href')).toBe('/programmes/prog-a');
    // The coordinator heads it (the claimant of its runs), its worker folded beneath.
    expect(progA.querySelector('[data-session="lane-a-project-a"]')).not.toBeNull();
    expect(progA.querySelector('[data-session="lane-b-project-a-w1"]')).toBeNull();
    fireEvent.click(within(progA).getByRole('button', { name: /^Show 1 worker/ }));
    expect(progA.querySelector('[data-session="lane-b-project-a-w1"]')).not.toBeNull();
    // A programme with no session starts folded; the ad-hoc session is under "other sessions", folded.
    expect(within(a).getByRole('link', { name: /Programme prog-b/ })).toBeTruthy();
    fireEvent.click(within(a).getByRole('button', { name: /other sessions \(1\)/ }));
    expect(a.querySelector('[data-session="lane-c-project-b"]')).not.toBeNull();
  });

  it('assigns an unassigned programme through the door and reads the index again', async () => {
    const assign = vi.spyOn(api, 'assignProgrammeProduct').mockResolvedValue({ ok: true, slug: 'prog-c', product: 2 });
    mount(<SidePanelList selectedId={null} onOpen={() => {}} fallback={null} />);
    answerIndex(ANSWER);
    fireEvent.change(screen.getByRole('combobox', { name: /Assign to a project: prog-c/ }), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('prog-c is now in Product B.'));
    expect(assign).toHaveBeenCalledWith('prog-c', 2);
    expect(api.products).toHaveBeenCalled();
  });

  it('ignores a legacy repository preference and exposes project management', () => {
    window.localStorage.setItem(PANEL_VIEW_KEY, 'repositories');
    mount(<SidePanelList selectedId={null} onOpen={() => {}} fallback={<p>repository cards</p>} />);
    answerIndex(ANSWER);
    expect(screen.queryByText('repository cards')).toBeNull();
    expect(screen.queryByText('By repository')).toBeNull();
    expect(screen.getByRole('link', { name: 'Manage projects' }).getAttribute('href')).toBe('/settings/projects');
    expect(screen.getByRole('button', { name: 'New project' })).toBeTruthy();
  });
});

describe('the project page', () => {
  it("draws the project's programmes as cards, its other sessions and its sources, with the way to Settings", () => {
    mount((store) => <ProjectScreen id={1} store={store} />);
    answerIndex(ANSWER);
    expect(screen.getByRole('heading', { level: 1, name: 'Product A' })).toBeTruthy();
    const cards = screen.getByRole('region', { name: 'Programmes' });
    expect(within(cards).getByRole('link', { name: 'Programme prog-a' }).getAttribute('href')).toBe('/programmes/prog-a');
    expect(cards.querySelector('[data-programme="prog-a"] .pp-card-facts')?.textContent).toBe('1 waiting on you · coordinator: alive');
    expect(cards.querySelector('[data-programme="prog-b"] .pp-card-facts')?.textContent).toBe('0 waiting on you · coordinator: none');
    expect(within(screen.getByRole('region', { name: 'Other sessions' })).getByRole('link').getAttribute('href')).toBe('/s/lane-c-project-b');
    expect(document.querySelector('[data-repositories="prog-a"]')?.textContent).toBe('project-a');
    expect(document.querySelector('[data-sources="repositories"]')?.textContent).toBe('project-a, project-b');
    expect(document.querySelector('[data-sources="pool"]')?.textContent).toBe("project-a's");
    expect(screen.getByRole('link', { name: 'Change in Settings › Projects' }).getAttribute('href')).toBe('/settings/projects');
  });
  it('says there is no such project for an id the index does not hold', () => {
    mount((store) => <ProjectScreen id={9} store={store} />);
    answerIndex(ANSWER);
    expect(screen.getByText('There is no such project.')).toBeTruthy();
  });
});

describe('the landing (call 1)', () => {
  it('replaces itself with the programme last opened here, and leaves no landing entry in history', async () => {
    window.localStorage.setItem(LAST_PROGRAMME_KEY, 'prog-a');
    history.replaceState(null, '', '/projects');
    mount(<ProjectsLanding />);
    answerIndex(ANSWER);
    await waitFor(() => expect(location.pathname).toBe('/programmes/prog-a'));
  });
  it('with none, opens the project that most needs the operator', async () => {
    history.replaceState(null, '', '/projects');
    mount(<ProjectsLanding />);
    answerIndex(ANSWER);
    await waitFor(() => expect(location.pathname).toBe('/projects/1'));
  });
  it('with no project, lists none and says where projects are made', () => {
    history.replaceState(null, '', '/projects');
    mount(<ProjectsLanding />);
    answerIndex({ ok: true, products: [], unassigned: [] });
    expect(screen.getByText(/Settings › Projects makes one/)).toBeTruthy();
    expect(location.pathname).toBe('/projects');
  });
});

describe('the programme screen (design §5.2, §5.6)', () => {
  it('opens on the tab its URL names, moves the URL with a tab, remembers the programme, and carries the portfolio bar', () => {
    history.replaceState(null, '', '/programmes/prog-a/waiting');
    mount((store) => <ProgrammeScreen slug="prog-a" tab="waiting" store={store} />);
    answerIndex(ANSWER);
    expect(screen.getByRole('tab', { name: /^Waiting on you/ }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: /^Runs & claims/ }));
    expect(location.pathname).toBe('/programmes/prog-a/runs');
    fireEvent.click(screen.getByRole('tab', { name: /^Work map/ }));
    expect(location.pathname).toBe('/programmes/prog-a');
    expect(window.localStorage.getItem(LAST_PROGRAMME_KEY)).toBe('prog-a');
    const bar = screen.getByRole('navigation', { name: 'Portfolio' });
    expect(within(bar).getByRole('link', { name: 'All programmes: 1 waiting on you (1 blocking)' }).getAttribute('href')).toBe('/programmes/all/waiting');
    expect(within(bar).getByRole('link', { name: /All programmes: 0 stalled/ }).getAttribute('href')).toBe('/runs?show=stalled');
  });

  it('groups the picker by project with All programmes first', async () => {
    mount((store) => <ProgrammeScreen slug="prog-a" store={store} />);
    answerIndex(ANSWER);
    fireEvent.click(screen.getByRole('button', { name: 'Switch programme' }));
    const links = (await screen.findAllByRole('link')).filter((a) => a.classList.contains('ph-picker-link'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/programmes/all/waiting', '/programmes/prog-a', '/programmes/prog-b', '/programmes/prog-c']);
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Product A', 'Unassigned']);
  });
});

describe('the palette (design §5.1)', () => {
  const ctx = (index?: CommandContext['index']): CommandContext => ({
    path: '/fleet', sessions: [], runs: [], navigate: () => {}, setSkin: () => {}, setTheme: () => {}, setCharacter: () => {},
    openShortcuts: () => {}, openNewSession: () => {}, openPalette: () => {}, paletteOpen: false, session: null, overview: null,
    home: { place: 'projects', why: 'none' }, overlordShown: false, ...(index === undefined ? {} : { index }),
  });
  it('offers "Go to project…" and "Go to programme…" only while the index lists one, each a page in the ranking order', () => {
    const ids = (c: CommandContext): string[] => available(baseCommands(), c).map((x) => x.id);
    expect(ids(ctx())).not.toContain('go-project');
    expect(ids(ctx())).not.toContain('go-programme');
    const index = { products: [{ id: 2, name: 'Product B' }, { id: 1, name: 'Product A' }], programmes: [{ slug: 'prog-a', title: 'A', ended: false, product: null }] };
    expect(ids(ctx(index))).toEqual(expect.arrayContaining(['go-project', 'go-programme']));
    const page = baseCommands().find((c) => c.id === 'go-project')!.run(ctx(index)) as { readonly commands: readonly { readonly title: string }[] };
    expect(page.commands.map((c) => c.title)).toEqual(['Product B', 'Product A']);
  });
});
