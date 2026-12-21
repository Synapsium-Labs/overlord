// Programme console C1 (design 2026-12-15 §5.0 to §5.2, §5.6, §6 calls 1, 9, 11, 12): the pure deciders. Neutral names only
// (`prog-a`, `project-a`, `lane-a-…`): the repository is public.
import { describe, expect, it } from 'vitest';
import type { ProgrammeRow } from '../../shared/api';
import type { ProductProgrammeWire, ProductWire } from '../../shared/products';
import type { PortfolioView } from '../../shared/portfolio';
import { fleetSession } from './fleetFixture';
import { itemView, runRow } from './ledgersFixture';
import { programmeBlocks } from '../src/ledgers/ledgerWords';
import { rankProducts, rankProgrammes } from '../src/ledgers/programmeRank';
import { projectTree, treeSessions, UNASSIGNED_KEY } from '../src/ledgers/projectTree';
import { projectsLanding } from '../src/ledgers/projectsLanding';
import { LAST_PROGRAMME_KEY, lastProgramme, rememberProgramme } from '../src/ledgers/lastProgramme';
import { PANEL_VIEW_KEY, rememberPanelView, storedPanelView } from '../src/ledgers/panelView';
import { consoleIndex } from '../src/ledgers/consoleIndex';
import { portfolioBar } from '../src/ledgers/portfolioBarWords';
import { programmePicker } from '../src/ledgers/programmeHeadWords';
import { coordinatorStateWord, progressLine, workersLine } from '../src/ledgers/treeWords';
import { portfolioOrderOf } from '../src/overlord/portfolioWords';
import { programmeEntries, projectEntries } from '../src/command/consoleEntries';
import { memoryStorage } from '../src/lib/storage';
import {
  ALL_PROGRAMMES_PATH, isProgrammeSlug, matchRoute, programmeTabOf, programmeTabPath, projectPath, RUNS_STALLED_PATH, runsShowsStalled,
  shellViewOf, topRouteOf,
} from '../src/lib/routes';

const wire = (slug: string, over: Partial<ProductProgrammeWire> = {}): ProductProgrammeWire =>
  ({ slug, title: `Programme ${slug}`, state: 'active', homeProject: null, ...over });
const product = (id: number, name: string, repositories: string[], programmes: ProductProgrammeWire[]): ProductWire => ({
  id, name, createdAt: 0, repositories, programmes, poolOf: repositories[0] ?? null, trackerOf: null,
  counts: { repositories: repositories.length, programmes: programmes.length, liveProgrammes: programmes.length, openRuns: 0 },
});
const row = (slug: string, over: Partial<ProgrammeRow> = {}): ProgrammeRow => ({
  slug, title: slug, currentWave: null, waveOf: null, claimedBy: null, waves: { working: 0, waiting: 0, queued: 0, done: 0, failed: 0 },
  lastMoveAt: null, ending: null, ...over,
}) as ProgrammeRow;
const ranked = (slug: string, over: Partial<{ title: string; ended: boolean; lastMoveAt: number | null }> = {}) =>
  ({ slug, title: slug, ended: false, lastMoveAt: null, ...over });

describe('the ranking (call 9: blocking first, then the portfolio, then the newest move, then the title)', () => {
  it('puts an ended programme last, a blocking one first, then the portfolio order, then the newest move, then the title', () => {
    const rows = [ranked('e', { ended: true }), ranked('d', { lastMoveAt: 5 }), ranked('c', { lastMoveAt: 9 }), ranked('b'), ranked('a'), ranked('z')];
    const items = [itemView({ program: 'z', neededBy: 'blocking' })];
    expect(rankProgrammes({ rows, portfolioOrder: ['b', 'a'], items }).map((p) => p.slug)).toEqual(['z', 'b', 'a', 'c', 'd', 'e']);
  });
  it('a blocking item that is not open blocks nothing', () => {
    const items = [itemView({ program: 'b', neededBy: 'blocking', state: 'done' })];
    expect(programmeBlocks('b', items)).toBe(false);
    expect(rankProgrammes({ rows: [ranked('a'), ranked('b')], portfolioOrder: ['a', 'b'], items }).map((p) => p.slug)).toEqual(['a', 'b']);
  });
  it('lifts to projects: each where its best programme stands, a project with none after, by name', () => {
    const products = [{ name: 'Zeta', programmes: [] }, { name: 'Beta', programmes: [{ slug: 'b' }] }, { name: 'Alpha', programmes: [{ slug: 'a' }] }, { name: 'Gamma', programmes: [] }];
    expect(rankProducts(products, [{ slug: 'b' }, { slug: 'a' }]).map((p) => p.name)).toEqual(['Beta', 'Alpha', 'Gamma', 'Zeta']);
  });
  it('reads the portfolio order off an answered or stale read, and none off any other', () => {
    const view = { at: 0, revision: 1, programmes: [{ slug: 'b' }, { slug: 'a' }] } as unknown as PortfolioView;
    expect(portfolioOrderOf({ state: 'answered', value: view, at: 0 })).toEqual(['b', 'a']);
    expect(portfolioOrderOf({ state: 'stale', value: view, at: 0, error: 'x' })).toEqual(['b', 'a']);
    expect(portfolioOrderOf({ state: 'loading' })).toEqual([]);
    expect(portfolioOrderOf({ state: 'absent' })).toEqual([]);
  });
});

describe('the project tree (calls P-d, P-e, P-f)', () => {
  const coord = fleetSession({ id: 'lane-a-project-a', project: 'project-a' });
  const worker = fleetSession({ id: 'lane-b-project-a-w1', project: 'project-a', openRun: { id: 11, state: 'working', claimedBy: 'lane-a-project-a' } });
  const reviewer = fleetSession({ id: 'lane-b-project-a-r1', project: 'project-a', openRun: { id: 12, state: 'working', claimedBy: 'lane-a-project-a' } });
  const adhoc = fleetSession({ id: 'lane-c-project-b', project: 'project-b' });
  const shared = fleetSession({ id: 'lane-c-project-c', project: 'project-c' });
  const stray = fleetSession({ id: 'lane-c-project-z', project: 'project-z' });
  const runs = [
    runRow({ id: 11, program: 'prog-a', claimedBy: 'lane-a-project-a', sessionId: 'lane-b-project-a-w1' }),
    runRow({ id: 12, program: 'prog-a', kind: 'review', claimedBy: 'lane-a-project-a', sessionId: 'lane-b-project-a-r1' }),
    runRow({ id: 13, program: 'prog-c', claimedBy: 'lane-a-project-a' }),
  ];
  const facts = {
    products: [
      product(1, 'Product A', ['project-a', 'project-b', 'project-c'], [wire('prog-a'), wire('prog-b'), wire('prog-old', { state: 'done' })]),
      product(2, 'Product B', ['project-c'], []),
    ],
    unassigned: [wire('prog-c')],
    rows: [row('prog-a', { boundSession: 'lane-a-project-a' })],
    sessions: [coord, worker, reviewer, adhoc, shared, stray],
    runs, items: [], portfolioOrder: [], waitingOf: (slug: string) => (slug === 'prog-a' ? 3 : 0),
  };
  const tree = projectTree(facts);
  it('leads with Unassigned while it holds anything, then the projects in the ranking order', () => {
    expect(tree.map((g) => g.key)).toEqual([UNASSIGNED_KEY, 'product:1', 'product:2']);
  });
  it('lists every programme that has not ended, with or without sessions, never an ended one', () => {
    expect(tree[1]!.programmes.map((p) => p.slug)).toEqual(['prog-a', 'prog-b']);
    expect(tree[0]!.programmes.map((p) => p.slug)).toEqual(['prog-c']);
  });
  it('heads a programme with its bound coordinator, its workers and reviewers folded beneath, and names what else it runs', () => {
    const a = tree[1]!.programmes[0]!;
    expect(a.coordinator?.id).toBe('lane-a-project-a');
    expect(a.workers.map((s) => s.id)).toEqual(['lane-b-project-a-w1', 'lane-b-project-a-r1']);
    expect(a.alsoRuns).toEqual(['prog-c']);
    expect(a.openRuns).toBe(2);
    expect(a.waiting).toBe(3);
    expect(workersLine(a.workers, runs)).toBe('1 worker · 1 reviewer');
  });
  it('places a coordinator once, under the programme it is bound to, not under the one it also claims', () => {
    expect(tree[0]!.programmes[0]!.coordinator).toBeNull();
    expect(treeSessions(tree).filter((s) => s.id === 'lane-a-project-a')).toHaveLength(1);
  });
  it("puts an ad-hoc session under its repository's project when the repository is in exactly one, else under Unassigned", () => {
    expect(tree[1]!.others.map((s) => s.id)).toEqual(['lane-c-project-b']);
    expect(tree[0]!.others.map((s) => s.id).sort()).toEqual(['lane-c-project-c', 'lane-c-project-z']);
  });
  it('sums a project\'s waiting, and says it is unknown while any programme\'s is', () => {
    expect(tree[1]!.waiting).toBe(3);
    expect(projectTree({ ...facts, waitingOf: () => null })[1]!.waiting).toBeNull();
  });
  it('takes the claimant as the head when the programme has no binding, and draws no Unassigned group with nothing in it', () => {
    const t = projectTree({ ...facts, rows: [], unassigned: [], sessions: [coord] });
    expect(t.map((g) => g.key)).toEqual(['product:1', 'product:2']);
    expect(t[0]!.programmes[0]!.coordinator?.id).toBe('lane-a-project-a');
  });
});

describe('the landing (call 1)', () => {
  const programmes = [{ slug: 'prog-a', ended: false }, { slug: 'prog-b', ended: true }];
  it('opens the programme last opened on this device while it is listed and has not ended', () => {
    expect(projectsLanding({ last: 'prog-a', programmes, rankedProducts: [{ id: 4 }] })).toEqual({ kind: 'go', href: '/programmes/prog-a' });
  });
  it('else the project that most needs the operator, else the list; waits while a read has not answered', () => {
    expect(projectsLanding({ last: 'prog-b', programmes, rankedProducts: [{ id: 4 }, { id: 2 }] })).toEqual({ kind: 'go', href: '/projects/4' });
    expect(projectsLanding({ last: null, programmes, rankedProducts: [] })).toEqual({ kind: 'list' });
    expect(projectsLanding({ last: null, programmes: null, rankedProducts: [{ id: 4 }] })).toEqual({ kind: 'wait' });
    expect(projectsLanding({ last: null, programmes, rankedProducts: null })).toEqual({ kind: 'wait' });
  });
  it('lands on the Fleet on a server with no projects read (absence permits)', () => {
    expect(projectsLanding({ last: 'prog-a', programmes: [], rankedProducts: [], absent: true })).toEqual({ kind: 'go', href: '/fleet' });
  });
  it('keeps the last programme per device under its own key, and reads anything else as nothing stored', () => {
    const store = memoryStorage();
    expect(lastProgramme(() => store)).toBeNull();
    expect(rememberProgramme('prog-a', () => store)).toBe(true);
    expect(store.getItem(LAST_PROGRAMME_KEY)).toBe('prog-a');
    expect(lastProgramme(() => store)).toBe('prog-a');
    store.setItem(LAST_PROGRAMME_KEY, 'a/b');
    expect(lastProgramme(() => store)).toBeNull();
    expect(rememberProgramme('all', () => store)).toBe(false);
  });
  it("keeps the side panel's view per device: the tree unless the repositories were chosen", () => {
    const store = memoryStorage();
    expect(storedPanelView(() => store)).toBe('projects');
    rememberPanelView('repositories', () => store);
    expect(store.getItem(PANEL_VIEW_KEY)).toBe('repositories');
    expect(storedPanelView(() => store)).toBe('repositories');
    store.setItem(PANEL_VIEW_KEY, 'junk');
    expect(storedPanelView(() => store)).toBe('projects');
  });
});

describe('the console index, the picker and the palette', () => {
  const products = { ok: true as const, products: [product(1, 'Product A', ['project-a'], [wire('prog-a'), wire('prog-x', { state: 'abandoned' })]), product(2, 'Product B', [], [wire('prog-b')])], unassigned: [wire('prog-c')] };
  const index = consoleIndex({ products, rows: [row('prog-b', { lastMoveAt: 9 }), row('prog-old')], portfolioOrder: ['prog-a'], items: [] });
  it('lists every programme, each with its project, in the ranking order (the unlisted by title), the ended last', () => {
    expect(index.programmes.map((p) => [p.slug, p.product?.name ?? null, p.ended])).toEqual([
      ['prog-a', 'Product A', false], ['prog-b', 'Product B', false], ['prog-old', null, false], ['prog-c', null, false], ['prog-x', 'Product A', true],
    ]);
    expect(index.products.map((p) => p.name)).toEqual(['Product A', 'Product B']);
  });
  it('groups the picker by project, the ended folded, the open one always listed', () => {
    const model = programmePicker({ index: index.programmes, rows: null, current: 'prog-b', waitingOf: () => 2, stalledOf: (s) => s === 'prog-a' });
    expect(model.groups.map((g) => [g.label, g.rows.map((r) => r.slug)])).toEqual([
      ['Product A', ['prog-a']], ['Product B', ['prog-b']], [null, ['prog-old', 'prog-c']],
    ]);
    expect(model.groups[1]!.rows[0]!.current).toBe(true);
    expect(model.groups[0]!.rows[0]!.stalled).toBe(true);
    expect(model.ended.map((r) => r.slug)).toEqual(['prog-x']);
    const lone = programmePicker({ index: [], rows: [row('prog-b')], current: 'prog-q', waitingOf: () => null, stalledOf: () => false });
    expect(lone.groups).toHaveLength(1);
    expect(lone.groups[0]!.rows.map((r) => r.slug)).toEqual(['prog-q', 'prog-b']);
  });
  it('offers one palette entry per project and per programme that has not ended, in the ranking order', () => {
    const nav: string[] = [];
    const ctx = { navigate: (h: string) => { nav.push(h); } } as never;
    const projects = projectEntries(index);
    expect(projects.map((c) => [c.title, c.tier])).toEqual([['Product A', 1], ['Product B', 2]]);
    projects[1]!.run(ctx);
    const progs = programmeEntries(index);
    expect(progs.map((c) => [c.title, c.group])).toEqual([
      ['Programme prog-a', 'Product A'], ['Programme prog-b', 'Product B'], ['prog-old', 'Unassigned'], ['Programme prog-c', 'Unassigned'],
    ]);
    progs[0]!.run(ctx);
    expect(nav).toEqual(['/projects/2', '/programmes/prog-a']);
  });
});

describe('the portfolio bar', () => {
  it('counts the active programmes, the stalled runs and what waits on the operator, each link to its place', () => {
    const runs = [runRow({ id: 1, program: 'prog-a' }), runRow({ id: 2, program: 'prog-a' }), runRow({ id: 3, program: 'prog-b', state: 'done' })];
    const bar = portfolioBar({
      programmes: [{ slug: 'prog-a', ended: false }, { slug: 'prog-b', ended: false }], runs, isStuck: (r) => r.id === 2,
      waiting: 7, items: [itemView({ neededBy: 'blocking' }), itemView({ id: 2 })],
    });
    expect(bar.map((f) => [f.text, f.href, f.tone])).toEqual([
      ['1 active', null, 'neutral'], ['1 stalled', RUNS_STALLED_PATH, 'danger'], ['7 waiting on you (1 blocking)', ALL_PROGRAMMES_PATH, 'danger'],
    ]);
  });
  it('says "—" for a frame not heard, never 0', () => {
    const bar = portfolioBar({ programmes: [], runs: null, isStuck: () => false, waiting: null, items: [] });
    expect(bar.map((f) => f.text)).toEqual(['— active', '— stalled', '— waiting on you']);
  });
});

describe('the words', () => {
  it("says the coordinator's state and the programme's progress", () => {
    expect(coordinatorStateWord(null)).toBe('coordinator: none');
    expect(coordinatorStateWord(fleetSession({ presence: 'dead' }))).toBe('coordinator: stopped');
    expect(coordinatorStateWord(fleetSession({ presence: 'asleep' }))).toBe('coordinator: asleep');
    expect(coordinatorStateWord(fleetSession({ presence: 'alive' }))).toBe('coordinator: alive');
    expect(progressLine({ done: 3, working: 1, waiting: 0, queued: 3, failed: 0 })).toBe('3 of 7 waves done');
    expect(progressLine({ done: 0, working: 0, waiting: 0, queued: 0, failed: 0 })).toBeNull();
  });
});

describe('the routes (§5.6)', () => {
  it('routes the landing, a project, a programme tab and the every-programme scope', () => {
    expect(matchRoute('/projects')?.route.id).toBe('projects');
    expect(matchRoute('/programmes')?.route.id).toBe('programmes');
    expect(matchRoute('/projects/12')).toMatchObject({ route: { id: 'project' }, param: '12' });
    expect(matchRoute('/projects/012')).toBeNull();
    expect(matchRoute('/projects/project-a/upkeep')?.route.id).toBe('upkeep');
    expect(matchRoute('/programmes/prog-a/runs')).toMatchObject({ route: { id: 'programme-tab' }, param: 'prog-a', rest: ['runs'] });
    expect(matchRoute('/programmes/prog-a/nope')).toBeNull();
    // Programme console C2 moved the one Waiting on you list to the scope's path: it is the `waiting` row itself, no redirect.
    expect(matchRoute('/programmes/all/waiting')?.route.id).toBe('waiting');
    expect(matchRoute('/programmes/all/runs')?.route.id).toBe('programmes-all-runs');
    expect(matchRoute('/programmes/all')).toBeNull();
    expect(isProgrammeSlug('all')).toBe(false);
  });
  it('builds a tab path and reads the tab back, work being the programme\'s own path', () => {
    expect(programmeTabPath('prog-a', 'work')).toBe('/programmes/prog-a');
    expect(programmeTabPath('prog-a', 'waiting')).toBe('/programmes/prog-a/waiting');
    expect(programmeTabOf(matchRoute('/programmes/prog-a/waiting'))).toBe('waiting');
    expect(programmeTabOf(matchRoute('/programmes/prog-a'))).toBe('work');
    expect(projectPath(3)).toBe('/projects/3');
  });
  it('places a project and a programme under Projects, and keeps them in the detail pane', () => {
    for (const p of ['/projects/3', '/programmes/prog-a', '/programmes/prog-a/runs', '/programmes', '/projects']) {
      expect(topRouteOf(p)?.id, p).toBe('projects');
    }
    expect(shellViewOf('/projects/3')).toBe('session');
  });
  it('reads the Runs board\'s stalled filter off its query', () => {
    expect(runsShowsStalled(new URL(RUNS_STALLED_PATH, 'https://x.invalid').search)).toBe(true);
    expect(runsShowsStalled('?show=other')).toBe(false);
  });
});
