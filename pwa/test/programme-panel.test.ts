// The box-and-members step both skins read (left-panel-programme-first, plan Task 1). `fleetBoxes` is lifted unchanged
// out of the Status view's `statusView`: its pins, status-groups.test.ts and status-programmes.test.tsx, stay green
// through the move commit, and these cases pin the lifted function's own contract: a box's members in card order (its
// children on its own card, then its far workers), a gone box with none, what is drawn, which coordinators are boxes at
// all, and the order the boxes come in.
//
// RED FIRST on the unchanged tree: `fleetBoxes` is not exported from `src/fleet/programmePanel.ts`, which does not exist.
//
// TASK 4 (the panel model, `programmePanel`): the second half of this file. Its cases are the plan's names, over full-tree
// fixtures built the way the fleet screen builds them (`fleetTree`, `fleetBoxes`, `openCards`). Two property cases run a
// seeded generator of fleets (no new dependency) through the panel and assert the partition and the Needs-you rule.
import { describe, expect, it } from 'vitest';
import type { FleetSession, RunSummary } from '../../shared/api';
import { fleetTree, type FleetTreeGroup } from '../src/fleet/fleetTree';
import { fleetRowKey, type FleetRow } from '../src/fleet/nestFleet';
import {
  boxOrder, fleetHues, footerWords, leadFacts, movementWords, programmeOrder, trayOf, type ProgrammeBoxView,
} from '../src/fleet/programmeBoxes';
import {
  fleetBoxes, programmeNeeds, programmePanel, type BoxClock, type PanelProgramme, type ProgrammePanel,
} from '../src/fleet/programmePanel';
import {
  foldRows, NO_ROLLUP_PREFS, rollupCard, selectionHolder, splitNoSessions, type RollupPrefs,
} from '../src/fleet/rollup';
import { boxDraws, statusKept, statusView, type StatusProgramme, type StatusViewGroup } from '../src/fleet/statusGroups';
import { openCards } from '../src/screens/usePrograms';
import { asking, HOUR, MIN, NOW, run, sess } from './rollupFixture';
import { withRunBinding } from './runBindingFixture';

const coord = (id: string, project: string, over: Partial<FleetSession> = {}): FleetSession =>
  sess(id, project, { role: 'coordinator', bucket: 'working', status: 'busy', ...over });
const worker = (id: string, project: string, over: Partial<FleetSession> = {}): FleetSession =>
  sess(id, project, { bucket: 'working', status: 'busy', ...over });

/** `billing` (coordinator `c1`, project-a): two children on its own card and one far worker on project-b's card.
 *  `search-index` (coordinator `c2`, project-b): one child. `c3` coordinates nothing. */
const fleet: FleetSession[] = [
  coord('c1', 'project-a'),
  worker('k1', 'project-a'),
  worker('k2', 'project-a', { bucket: 'done' }),
  coord('c2', 'project-b'),
  worker('k3', 'project-b'),
  worker('far', 'project-b'),
  coord('c3', 'project-a'),
  sess('lone', 'project-a', { bucket: 'idle' }),
];
const runs: RunSummary[] = [
  run(1, 'c1', 'k1', { program: 'billing', project: 'project-a' }),
  run(2, 'c1', 'k2', { program: 'billing', project: 'project-a' }),
  run(3, 'c2', 'k3', { program: 'search-index', project: 'project-b' }),
  run(4, 'c1', 'far', { program: 'billing', project: 'project-b' }),
];
const QUIET = 2 * HOUR;
const clock = (over: Partial<BoxClock> = {}): BoxClock => ({ now: NOW, quietMs: QUIET, paused: false, ...over });
const lookupIn = (s: readonly FleetSession[]) => (id: string): FleetSession | null => s.find((x) => x.id === id) ?? null;

function boxesOf(s: FleetSession[] = fleet, r: RunSummary[] = runs, frameSeen = true, c: BoxClock = clock()) {
  const bound = withRunBinding(s, r);
  return fleetBoxes(fleetTree(bound, ['project-a', 'project-b'], r), lookupIn(bound), frameSeen, c);
}
const ids = (xs: readonly { readonly session: FleetSession }[]): string[] => xs.map((x) => x.session.id);

describe('fleetBoxes (left-panel-programme-first, Task 1)', () => {
  it("a box's members are its children on its own card, then its far workers, each in its card's order", () => {
    const { boxes } = boxesOf();
    const c1 = boxes.find((b) => b.view.coordinatorId === 'c1')!;
    expect(ids(c1.members)).toEqual(['k1', 'k2', 'far']);
    expect(c1).toMatchObject({ project: 'project-a', gone: false });
    expect(ids(boxes.find((b) => b.view.coordinatorId === 'c2')!.members)).toEqual(['k3']);
  });

  it('a coordinator measured dead is a gone box with no members: its head is drawn, its workers are not', () => {
    const dead = { status: 'dead' as const, presence: 'dead' as const, bucket: 'dead' as const, lifecycle: 'orphan' as const };
    const { boxes, drawn } = boxesOf(fleet.map((x) => (x.id === 'c1' ? { ...x, ...dead } : x)));
    const c1 = boxes.find((b) => b.view.coordinatorId === 'c1')!;
    expect(c1).toMatchObject({ gone: true, members: [], state: 'moving' });
    expect(drawn.has('c1')).toBe(true);
    for (const id of ['k1', 'k2', 'far']) expect(drawn.has(id), id).toBe(false);
    // A live box beside it is untouched.
    expect(ids(boxes.find((b) => b.view.coordinatorId === 'c2')!.members)).toEqual(['k3']);
    // A frame not yet seen measures nothing, so nothing is gone.
    expect(boxesOf(fleet.map((x) => (x.id === 'c1' ? { ...x, ...dead } : x)), runs, false).boxes.every((b) => !b.gone)).toBe(true);
  });

  it("a gone box's state reads only its coordinator's own ask; a live box's reads its members' asks too", () => {
    const dead = { status: 'dead' as const, presence: 'dead' as const, bucket: 'dead' as const, lifecycle: 'orphan' as const };
    const askingKid = (id: string) => (x: FleetSession): FleetSession =>
      (x.id === id ? { ...x, ...asking({ ask: { state: 'held', parentId: 'c1', answeredBy: null } }) } : x);
    const live = boxesOf(fleet.map(askingKid('k1'))).boxes.find((b) => b.view.coordinatorId === 'c1')!;
    expect(live.state).toBe('needs');
    const gone = boxesOf(fleet.map(askingKid('k1')).map((x) => (x.id === 'c1' ? { ...x, ...dead } : x)))
      .boxes.find((b) => b.view.coordinatorId === 'c1')!;
    expect(gone).toMatchObject({ gone: true, state: 'moving' });
  });

  it('drawn holds every head, gone ones included, and every member, and nothing else', () => {
    const { drawn } = boxesOf();
    expect([...drawn].sort()).toEqual(['c1', 'c2', 'far', 'k1', 'k2', 'k3']);
    expect(drawn.has('lone')).toBe(false);
  });

  it('a coordinator that claims no open run is no box, and is not drawn', () => {
    const { boxes, drawn } = boxesOf();
    expect(boxes.map((b) => b.view.coordinatorId).sort()).toEqual(['c1', 'c2']);
    expect(drawn.has('c3')).toBe(false);
  });

  it('boxes come in boxOrder: a box quiet past the threshold before one that is moving', () => {
    const moved = (at: number) => runs.map((r) => ({ ...r, lastMoveAt: r.claimedBy === 'c2' ? at : NOW - MIN }));
    expect(boxesOf(fleet, moved(NOW - QUIET)).boxes.map((b) => [b.view.coordinatorId, b.state])).toEqual([['c2', 'stalled'], ['c1', 'moving']]);
    // A millisecond short of the threshold both are moving, and within a rank the longest quiet comes first.
    expect(boxesOf(fleet, moved(NOW - QUIET + 1)).boxes.map((b) => [b.view.coordinatorId, b.state])).toEqual([['c2', 'moving'], ['c1', 'moving']]);
    // With no move known on either, the tree's card order stands.
    expect(boxesOf(fleet, runs).boxes.map((b) => b.view.coordinatorId)).toEqual(['c1', 'c2']);
  });
});

// ─── Task 4: the panel model ────────────────────────────────────────────────────────────────────────────────────────

const PROJECTS = ['project-a', 'project-b', 'project-c'];
const DEAD = { status: 'dead' as const, presence: 'dead' as const, bucket: 'dead' as const, lifecycle: 'orphan' as const };
const askOf = (parentId: string): Partial<FleetSession> => asking({ ask: { state: 'held', parentId, answeredBy: null } });
const openAll = (ids: readonly string[]): RollupPrefs => ({ projects: {}, openChildren: [...ids] });
const NO_EXTRAS = (): { landingLine: boolean; adding: boolean } => ({ landingLine: false, adding: false });

interface BuildOpts { frameSeen?: boolean; clock?: BoxClock; prefs?: RollupPrefs; selectedId?: string | null }

/** The panel over a fleet, built the way the fleet screen builds it: the full tree, its boxes, the board's cards. */
function build(s: readonly FleetSession[], r: readonly RunSummary[], o: BuildOpts = {}) {
  const bound = withRunBinding(s, r);
  const frameSeen = o.frameSeen ?? true;
  const clk = o.clock ?? clock();
  const runList = [...r];
  const tree = fleetTree(bound, PROJECTS, runList);
  const coordOf = lookupIn(bound);
  const boxes = fleetBoxes(tree, coordOf, frameSeen, clk);
  const cards = openCards(runList, null);
  const panel = programmePanel(
    cards, bound, PROJECTS, {}, tree, boxes, coordOf, frameSeen, clk, o.prefs ?? NO_ROLLUP_PREFS, o.selectedId ?? null,
  );
  return { panel, tree, boxes, bound, cards };
}

const slugsOf = (ps: readonly PanelProgramme[]): string[] => ps.map((p) => p.card.row.slug);
const sessionIds = (rows: readonly { readonly kind: string }[]): string[] =>
  rows.flatMap((r) => (r.kind === 'session' ? [(r as Extract<FleetRow, { kind: 'session' }>).session.id] : []));
const rowKeys = (rows: readonly { readonly kind: string }[]): string[] =>
  rows.flatMap((r) => (r.kind === 'summary' ? [] : [fleetRowKey(r as FleetRow)]));
const restRow = (panel: ProgrammePanel, project: string): FleetTreeGroup => panel.rest.find((g) => g.project === project)!;
const programmeOf = (panel: ProgrammePanel, slug: string): PanelProgramme =>
  [...panel.needs, ...panel.programmes].find((p) => p.card.row.slug === slug)!;

/** `billing`: `coord-a` on project-a with two children there and one far worker on project-b; a plain session on project-c. */
const billing = (): { sessions: FleetSession[]; runs: RunSummary[] } => ({
  sessions: [
    coord('coord-a', 'project-a'), worker('k1', 'project-a'), worker('k2', 'project-a'), worker('far', 'project-b'),
    sess('plain', 'project-c', { bucket: 'idle' }),
  ],
  runs: [
    run(1, 'coord-a', 'k1', { program: 'billing', project: 'project-a', lastMoveAt: NOW - MIN }),
    run(2, 'coord-a', 'k2', { program: 'billing', project: 'project-a', lastMoveAt: NOW - MIN }),
    run(3, 'coord-a', 'far', { program: 'billing', project: 'project-b', lastMoveAt: NOW - MIN }),
  ],
});

/** A programme whose coordinator is not in the fleet list: no worker, one open run. */
const ghostRun = (id: number, slug: string, by: string, over: Partial<RunSummary> = {}): RunSummary =>
  run(id, by, null, { program: slug, project: 'project-b', ...over });

const swap = (s: readonly FleetSession[], id: string, over: Partial<FleetSession>): FleetSession[] =>
  s.map((x) => (x.id === id ? { ...x, ...over } : x));

describe('programmePanel (left-panel-programme-first, Task 4)', () => {
  it('no programme: lead projects', () => {
    const { panel, tree } = build(billing().sessions, []);
    expect(panel.lead).toBe('projects');
    expect(panel.rest).toEqual(tree);
    expect([panel.needs, panel.programmes, panel.programmesKept, panel.needsLone]).toEqual([[], [], [], []]);
  });

  it('a led programme draws its head, its subtree and its far member, once', () => {
    const f = billing();
    const { panel } = build(f.sessions, f.runs, { prefs: openAll(['coord-a']) });
    const p = programmeOf(panel, 'billing');
    expect(p).toMatchObject({ kind: 'led', state: 'moving' });
    expect(p.box?.view.coordinatorId).toBe('coord-a');
    expect(p.treeCard?.project).toBe('project-a');
    expect(rowKeys(p.rows)).toEqual(['coord-a', 'k1', 'k2', 'far']);
    expect(p.rows.filter((r) => r.kind !== 'summary').map((r) => r.depth)).toEqual([0, 1, 1, 1]);
    expect(p.kicker).toMatchObject({ slug: 'billing', repos: ['project-a', 'project-b'], coordinatorWords: null, lastMoveAt: NOW - MIN });
  });

  it('a far worker of a live head is drawn once', () => {
    const f = billing();
    const { panel } = build(f.sessions, f.runs, { prefs: openAll(['coord-a']) });
    expect(sessionIds(programmeOf(panel, 'billing').rows)).toContain('far');
    expect(sessionIds(restRow(panel, 'project-b').rows)).not.toContain('far');
    expect(restRow(panel, 'project-b').sessions.map((s) => s.id)).not.toContain('far');
  });

  it('a far worker of a dead head stays in the rest', () => {
    const f = billing();
    const { panel } = build(swap(f.sessions, 'coord-a', DEAD), f.runs, { prefs: openAll(['coord-a']) });
    const p = programmeOf(panel, 'billing');
    expect(p).toMatchObject({ kind: 'led' });
    expect(p.box?.gone).toBe(true);
    expect(rowKeys(p.rows)).toEqual(['coord-a', 'k1', 'k2']);
    expect(sessionIds(restRow(panel, 'project-b').rows)).toEqual(['far']);
  });

  it("a dead head's far run is drawn once", () => {
    // The far run is homed on project-c and works on project-b: project-c's card lists it as abroad in the full tree.
    const f = billing();
    const runs = f.runs.map((r) => (r.id === 3 ? { ...r, homeProject: 'project-c' } : r));
    const live = build(f.sessions, runs, { prefs: openAll(['coord-a']) });
    expect(live.tree.find((g) => g.project === 'project-c')!.abroad.map((r) => r.id)).toEqual([3]);
    // Live head: its far worker is a drawn row, so no abroad line names the run anywhere.
    expect(programmeOf(live.panel, 'billing').abroad).toEqual([]);
    expect(restRow(live.panel, 'project-c').abroad).toEqual([]);
    // Dead head: the worker stays in the rest, the run is the programme's abroad line, and its home card drops it.
    const dead = build(swap(f.sessions, 'coord-a', DEAD), runs, { prefs: openAll(['coord-a']) });
    expect(programmeOf(dead.panel, 'billing').abroad.map((r) => r.id)).toEqual([3]);
    expect(restRow(dead.panel, 'project-c').abroad).toEqual([]);
  });

  it('a card emptied by the panel goes to the no-sessions section', () => {
    const sessions = [coord('coord-a', 'project-a'), worker('k1', 'project-a'), worker('far', 'project-b')];
    const runs = [
      run(1, 'coord-a', 'k1', { program: 'billing', project: 'project-a' }),
      run(2, 'coord-a', 'far', { program: 'billing', project: 'project-b' }),
    ];
    const { panel, tree } = build(sessions, runs);
    // In the full tree project-b holds the far worker; in the rest it holds nothing, so it is a no-sessions card.
    expect(splitNoSessions(tree, NO_EXTRAS, null).listed.map((g) => g.project)).toContain('project-b');
    const split = splitNoSessions(panel.rest, NO_EXTRAS, null);
    expect(split.listed.map((g) => g.project)).not.toContain('project-b');
    expect(split.noSessions.map((g) => g.project)).toContain('project-b');
  });

  it('a card whose asking row moved is not held', () => {
    const sessions = [coord('coord-a', 'project-a'), worker('k1', 'project-a'), worker('far', 'project-b', askOf('coord-a'))];
    const runs = [
      run(1, 'coord-a', 'k1', { program: 'billing', project: 'project-a' }),
      run(2, 'coord-a', 'far', { program: 'billing', project: 'project-b' }),
    ];
    const { panel, tree } = build(sessions, runs, { selectedId: 'far' });
    const full = tree.find((g) => g.project === 'project-b')!;
    expect(full.attention).toBe(true);
    expect(rollupCard(full, NO_ROLLUP_PREFS, NOW, null).pinnedOpen).toBe(true);
    const left = restRow(panel, 'project-b');
    expect(left.attention).toBe(false);
    expect(rollupCard(left, NO_ROLLUP_PREFS, NOW, null).pinnedOpen).toBe(false);
    expect(selectionHolder(tree, 'far')).toBe('project-b');
    expect(selectionHolder(panel.rest, 'far')).toBeNull();
    expect(panel.restHeld).toBe(false);
  });

  it("a dead coordinator's spawn goes with its head", () => {
    const sessions = [coord('coord-a', 'project-a', DEAD), worker('k1', 'project-a')];
    const runs = [
      run(1, 'coord-a', 'k1', { program: 'billing', project: 'project-a' }),
      run(2, 'coord-a', null, { program: 'billing', project: 'project-a', state: 'planned', dispatchStartedAt: NOW - MIN }),
    ];
    const { panel, tree } = build(sessions, runs, { prefs: openAll(['coord-a']) });
    expect(tree.find((g) => g.project === 'project-a')!.rows.map(fleetRowKey)).toContain('spawn:2');
    expect(rowKeys(programmeOf(panel, 'billing').rows)).toEqual(['coord-a', 'k1', 'spawn:2']);
    expect(restRow(panel, 'project-a').rows).toEqual([]);
  });

  it("a dead coordinator's asking worker makes its programme need you", () => {
    const f = billing();
    const dead = swap(swap(f.sessions, 'coord-a', DEAD), 'k1', askOf('coord-a'));
    const { panel, boxes } = build(dead, f.runs, { prefs: openAll(['coord-a']) });
    // `fleetBoxes` keeps G3's rule for the gone box: its coordinator's own ask only.
    expect(boxes.boxes.find((b) => b.view.coordinatorId === 'coord-a')).toMatchObject({ gone: true, state: 'moving' });
    expect(slugsOf(panel.needs)).toEqual(['billing']);
    expect(programmeOf(panel, 'billing').state).toBe('needs');
    expect(sessionIds(programmeOf(panel, 'billing').rows)).toContain('k1');
    expect(panel.needsLone.map((l) => l.row.kind === 'session' && l.row.session.id)).not.toContain('k1');
  });

  it('an orphaned programme has a row', () => {
    const f = billing();
    const runs = [...f.runs, ghostRun(10, 'port-api', 'ghost', { lastMoveAt: NOW - 3 * HOUR })];
    const { panel } = build(f.sessions, runs);
    const orphan = programmeOf(panel, 'port-api');
    expect(orphan).toMatchObject({ kind: 'orphan', state: 'stalled', box: null, treeCard: null, rows: [], abroad: [] });
    // Stalled first, though `openCards` lists billing first.
    expect(slugsOf(panel.programmes)).toEqual(['port-api', 'billing']);
  });

  it('a missing coordinator is not gone', () => {
    const { panel } = build(billing().sessions, [...billing().runs, ghostRun(10, 'port-api', 'ghost')]);
    const words = programmeOf(panel, 'port-api').kicker.coordinatorWords;
    expect(words).toBe('coordinated by ghost');
    expect(words).not.toMatch(/gone/);
    // An archived coordinator is no row, so its programme is an orphan: a frame not yet seen measures nothing, so it reads
    // no more gone than a missing one; the landed frame's measured presence of it decides after that.
    const archived = [...billing().sessions, sess('coord-z', 'project-a', { role: 'coordinator', archivedAt: NOW - HOUR })];
    const runs = [...billing().runs, ghostRun(10, 'port-api', 'coord-z')];
    const unseen = build(archived, runs, { frameSeen: false });
    expect(programmeOf(unseen.panel, 'port-api')).toMatchObject({ kind: 'orphan' });
    expect(programmeOf(unseen.panel, 'port-api').kicker.coordinatorWords).toBe('coordinated by coord-z');
    const seen = programmeOf(build(archived, runs).panel, 'port-api').kicker.coordinatorWords;
    // Measured: the landed frame lists the archived row, so its presence reads gone and the words say so.
    expect(seen).toBe('coordinator gone');
  });

  it('a server verdict of gone reads gone', () => {
    const f = billing();
    const { panel } = build(f.sessions, [...f.runs, ghostRun(10, 'port-api', 'ghost', { coordinatorGone: true })]);
    expect(programmeOf(panel, 'port-api').kicker.coordinatorWords).toBe('coordinator gone');
    // The verdict decides both ways: `false` with a coordinator no row measures says nothing of it, and never "gone".
    const alive = build(f.sessions, [...f.runs, ghostRun(10, 'port-api', 'coord-b', { coordinatorGone: false })]);
    expect(programmeOf(alive.panel, 'port-api').kicker.coordinatorWords).toBe('coordinated by coord-b');
  });

  it('a second programme has a row', () => {
    const sessions = [coord('coord-a', 'project-a'), worker('w1', 'project-a'), worker('w2', 'project-a'), worker('w3', 'project-a'),
      worker('w4', 'project-a')];
    const named = { programTitle: 'billing' };
    const runs = [
      run(1, 'coord-a', 'w1', { program: 'billing', project: 'project-a', ...named }),
      run(2, 'coord-a', 'w2', { program: 'billing', project: 'project-a', ...named }),
      run(3, 'coord-a', 'w3', { program: 'billing', project: 'project-a', ...named }),
      run(4, 'coord-a', 'w4', { program: 'docs-sweep', project: 'project-a' }),
    ];
    const { panel } = build(sessions, runs, { prefs: openAll(['coord-a']) });
    expect(programmeOf(panel, 'billing')).toMatchObject({ kind: 'led' });
    const second = programmeOf(panel, 'docs-sweep');
    expect(second).toMatchObject({ kind: 'second', rows: [] });
    expect(second.box?.view.coordinatorId).toBe('coord-a');
    expect(second.kicker.coordinatorWords).toBe('coordinated by coord-a, under billing');
    // Its worker is a child of the coordinator, drawn once, in the led row.
    expect(sessionIds(programmeOf(panel, 'billing').rows)).toContain('w4');
  });

  it('a slug two boxes lead draws one led row per box, in tree card order', () => {
    const sessions = [coord('coord-a', 'project-a'), coord('coord-b', 'project-b'), worker('wa1', 'project-a'), worker('wa2', 'project-a'),
      worker('wb1', 'project-b'), worker('wb2', 'project-b')];
    const runs = [
      run(1, 'coord-a', 'wa1', { program: 'billing', project: 'project-a' }),
      run(2, 'coord-a', 'wa2', { program: 'billing', project: 'project-a' }),
      run(3, 'coord-b', 'wb1', { program: 'billing', project: 'project-b' }),
      run(4, 'coord-b', 'wb2', { program: 'billing', project: 'project-b' }),
    ];
    const { panel, tree } = build(sessions, runs, { prefs: openAll(['coord-a', 'coord-b']) });
    const rows = [...panel.needs, ...panel.programmes];
    expect(rows.map((p) => [p.card.row.slug, p.kind])).toEqual([['billing', 'led'], ['billing', 'led']]);
    const heads = rows.map((p) => sessionIds(p.rows)[0]);
    const inTree = tree.flatMap((g) => g.rows).flatMap((r) => (r.kind === 'session' && r.depth === 0 && r.session.role === 'coordinator' ? [r.session.id] : []));
    expect(heads).toEqual(inTree);
    expect(rows.map((p) => sessionIds(p.rows).length)).toEqual([3, 3]);
  });

  it('a second or orphan programme needs nothing by itself', () => {
    const sessions = [coord('coord-a', 'project-a'), worker('w1', 'project-a'), worker('w2', 'project-a'), worker('w3', 'project-a'),
      worker('w4', 'project-a', askOf('coord-a')), worker('ow', 'project-b', askOf('ghost'))];
    const runs = [
      run(1, 'coord-a', 'w1', { program: 'billing', project: 'project-a' }),
      run(2, 'coord-a', 'w2', { program: 'billing', project: 'project-a' }),
      run(3, 'coord-a', 'w3', { program: 'billing', project: 'project-a' }),
      run(4, 'coord-a', 'w4', { program: 'docs-sweep', project: 'project-a' }),
      run(5, 'ghost', 'ow', { program: 'search-index', project: 'project-b' }),
    ];
    const { panel } = build(sessions, runs);
    expect(slugsOf(panel.needs)).toEqual(['billing']);
    expect(slugsOf(panel.programmes).sort()).toEqual(['docs-sweep', 'search-index']);
    // w4 is drawn once, inside billing's row; the orphan's asking worker is a lone row.
    expect(sessionIds(programmeOf(panel, 'billing').rows)).toContain('w4');
    expect(panel.needsLone.map((l) => [l.project, l.row.kind === 'session' ? l.row.session.id : null])).toEqual([['project-b', 'ow']]);
  });

  it('stalled is a programme, not Needs you', () => {
    const f = billing();
    const { panel } = build(f.sessions, [...f.runs, ghostRun(10, 'port-api', 'ghost', { lastMoveAt: NOW - 5 * HOUR })]);
    expect(slugsOf(panel.needs)).toEqual([]);
    expect(programmeOf(panel, 'port-api').state).toBe('stalled');
    expect(slugsOf(panel.programmes)).toContain('port-api');
  });

  it('programme order: rank, then the oldest known move first', () => {
    const at = (m: number) => ({ lastMoveAt: NOW - m * MIN });
    const runs = [
      ghostRun(1, 'billing', 'g1', at(10)), ghostRun(2, 'search-index', 'g2', at(3 * 60)),
      ghostRun(3, 'port-api', 'g3', at(5 * 60)), ghostRun(4, 'docs-sweep', 'g4', at(30)),
    ];
    const { panel } = build([], runs);
    expect(slugsOf(panel.programmes)).toEqual(['port-api', 'search-index', 'docs-sweep', 'billing']);
    // The comparison itself, one rank table with `boxOrder`.
    expect(programmeOrder({ state: 'stalled', lastMoveAt: 5 }, { state: 'moving', lastMoveAt: 1 })).toBeLessThan(0);
    expect(programmeOrder({ state: 'moving', lastMoveAt: 5 }, { state: 'paused', lastMoveAt: 9 })).toBeLessThan(0);
    expect(programmeOrder({ state: 'moving', lastMoveAt: 9 }, { state: 'moving', lastMoveAt: 5 })).toBeGreaterThan(0);
    expect(programmeOrder({ state: 'needs', lastMoveAt: null }, { state: 'stalled', lastMoveAt: 1 })).toBeLessThan(0);
    const view = { lastMoveAt: 5 } as ProgrammeBoxView;
    expect(boxOrder({ state: 'stalled', view }, { state: 'moving', view })).toBe(programmeOrder({ state: 'stalled', lastMoveAt: 5 }, { state: 'moving', lastMoveAt: 5 }));
  });

  it('equal programmes keep input order', () => {
    // Three titles in an order that is neither ascending nor descending, so a title tie in the panel's own sort, in either
    // direction, would reorder them away from the cards' order (mutation M11d).
    const runs = [ghostRun(1, 'search-index', 'g1', { programTitle: 'Search index' }), ghostRun(2, 'billing', 'g2', { programTitle: 'Billing' }),
      ghostRun(3, 'port-api', 'g3', { programTitle: 'Port the API' })];
    const { panel, cards } = build([], runs);
    expect(slugsOf(panel.programmes)).toEqual(cards.map((c) => c.row.slug));
    expect(slugsOf(panel.programmes)).toEqual(['search-index', 'billing', 'port-api']);
    expect(programmeOrder({ state: 'moving', lastMoveAt: null }, { state: 'moving', lastMoveAt: 3 })).toBe(0);
    expect(programmeOrder({ state: 'moving', lastMoveAt: 3 }, { state: 'moving', lastMoveAt: 3 })).toBe(0);
  });

  it("the no-box kicker's move", () => {
    const at = NOW - (2 * HOUR + 10 * MIN);
    const { panel } = build([], [ghostRun(1, 'port-api', 'ghost', { lastMoveAt: at, state: 'awaiting-review' })]);
    const p = programmeOf(panel, 'port-api');
    expect(p.kicker.lastMoveAt).toBe(at);
    expect(movementWords({ lastMoveAt: p.kicker.lastMoveAt, waiting: p.kicker.waiting }, p.state, NOW)).toBe('no move 2h 10m · awaiting review');
    expect(p.lastMoveAt).toBe(at);
  });

  it('the kicker reads the frame facts of its own open runs', () => {
    const runs = [ghostRun(1, 'port-api', 'ghost', { wave: 3, waveOf: 8 })];
    const { panel, cards } = build([], runs);
    const { kicker } = programmeOf(panel, 'port-api');
    expect(kicker).toMatchObject({ slug: 'port-api', title: cards[0]!.title, frame: leadFacts(cards[0]!.open).progress, repos: ['project-b'] });
    expect(leadFacts(cards[0]!.open).progress).toEqual({ wave: 3, waveOf: 8 });
  });

  it('kept through a closed fold', () => {
    const f = billing();
    const runs = [...f.runs, ghostRun(10, 'search-index', 'g1', { lastMoveAt: NOW - MIN }),
      ghostRun(11, 'port-api', 'g2', { lastMoveAt: NOW - 5 * HOUR })];
    const held = build(f.sessions, runs, { selectedId: 'k1' }).panel;
    expect(slugsOf(held.programmes)).toEqual(['port-api', 'billing', 'search-index']);
    expect(slugsOf(held.programmesKept)).toEqual(['port-api', 'billing']);
    // Nothing open: only the stalled one is kept.
    expect(slugsOf(build(f.sessions, runs).panel.programmesKept)).toEqual(['port-api']);
  });

  it('an asking plain row is in Needs you', () => {
    const f = billing();
    const sessions = [...f.sessions, sess('plain-c', 'project-c', askOf('x'))];
    const { panel } = build(sessions, f.runs);
    expect(panel.needsLone.map((l) => [l.project, l.row.kind === 'session' ? l.row.session.id : null])).toEqual([['project-c', 'plain-c']]);
    expect(sessionIds(restRow(panel, 'project-c').rows)).toEqual(['plain']);
    expect(restRow(panel, 'project-c').attention).toBe(false);
    // With no programme at all the list is today's: nothing is lifted.
    expect(build(sessions, []).panel.needsLone).toEqual([]);
  });

  it('a session abroad stays where the tree puts it', () => {
    const f = billing();
    const sessions = [...f.sessions, sess('away', 'project-a', { bucket: 'idle', boardProject: 'project-b' })];
    const { panel, tree } = build(sessions, f.runs);
    const home = (p: ProgrammePanel['rest']) => p.find((g) => g.project === 'project-b')!.rows.map(fleetRowKey);
    expect(home(panel.rest)).toEqual(tree.find((g) => g.project === 'project-b')!.rows.map(fleetRowKey).filter((k) => k !== 'far'));
    expect(home(panel.rest)).toContain('away');
    expect(restRow(panel, 'project-a').elsewhere).toEqual([{ project: 'project-b', count: 1 }]);
  });

  it('the tray folds as a card does', () => {
    const sessions = [coord('coord-a', 'project-a'), worker('w1', 'project-a'), worker('w2', 'project-a'),
      worker('f1', 'project-b'), worker('f2', 'project-b')];
    const runs = ['w1', 'w2', 'f1', 'f2'].map((w, i) => run(i + 1, 'coord-a', w, { program: 'billing', project: w.startsWith('f') ? 'project-b' : 'project-a' }));
    const folded = programmeOf(build(sessions, runs).panel, 'billing');
    expect(folded.rows.map((r) => r.kind)).toEqual(['session', 'summary']);
    expect(folded.rows[1]).toMatchObject({ kind: 'summary', total: 4, expanded: false });
    // The coordinator's own line opens it, as it does on a card.
    const open = programmeOf(build(sessions, runs, { prefs: openAll(['coord-a']) }).panel, 'billing');
    expect(rowKeys(open.rows)).toEqual(['coord-a', 'w1', 'w2', 'f1', 'f2']);
    expect(open.rows.find((r) => r.kind === 'summary')).toMatchObject({ total: 4, expanded: true });
    // An asking worker stays drawn under the fold, a far one too.
    const asks = programmeOf(build(swap(sessions, 'f1', askOf('coord-a')), runs).panel, 'billing');
    expect(rowKeys(asks.rows)).toEqual(['coord-a', 'f1']);
    expect(asks.rows.map((r) => r.kind)).toEqual(['session', 'summary', 'session']);
    expect(asks.state).toBe('needs');
    // The same rollup a card runs: `foldRows` is its fold.
    const head = programmeOf(build(sessions, runs, { prefs: openAll(['coord-a']) }).panel, 'billing');
    const flat = head.rows.filter((r) => r.kind !== 'summary') as FleetRow[];
    expect(foldRows(flat, new Set(), null)).toEqual(folded.rows);
  });

  it('the footer counts far members', () => {
    const sessions = [coord('coord-a', 'project-a'), worker('w1', 'project-a'), worker('w2', 'project-a'),
      worker('f1', 'project-b'), worker('f2', 'project-b')];
    const runs = ['w1', 'w2', 'f1', 'f2'].map((w, i) => run(i + 1, 'coord-a', w, { program: 'billing', project: w.startsWith('f') ? 'project-b' : 'project-a' }));
    const open = build(sessions, runs, { prefs: openAll(['coord-a']) });
    expect(footerWords(trayOf(programmeOf(open.panel, 'billing').rows, 'coord-a'))).toEqual(['hide 4 workers']);
    const folded = build(sessions, runs);
    const words = footerWords(trayOf(programmeOf(folded.panel, 'billing').rows, 'coord-a'));
    expect(words?.[0]).toBe('4 more workers');
    // One far worker asking stays drawn: the footer counts the three the fold hides.
    const asks = build(swap(sessions, 'f1', askOf('coord-a')), runs);
    expect(footerWords(trayOf(programmeOf(asks.panel, 'billing').rows, 'coord-a'))?.[0]).toBe('3 more workers');
  });

  it("a led programme's kicker move is the row's move, the one its state stalls by", () => {
    // `coord-a` leads billing (moved half an hour ago) and also claims docs-sweep, which moved seconds ago: the box's move,
    // the one `boxState` reads, is the newer, and the kicker words the same span the state does.
    const sessions = [coord('coord-a', 'project-a'), worker('w1', 'project-a'), worker('w2', 'project-a'), worker('w3', 'project-a'),
      worker('w4', 'project-a')];
    const runs = [
      run(1, 'coord-a', 'w1', { program: 'billing', project: 'project-a', lastMoveAt: NOW - 30 * MIN }),
      run(2, 'coord-a', 'w2', { program: 'billing', project: 'project-a', lastMoveAt: NOW - 30 * MIN }),
      run(3, 'coord-a', 'w3', { program: 'billing', project: 'project-a', lastMoveAt: NOW - 30 * MIN }),
      run(4, 'coord-a', 'w4', { program: 'docs-sweep', project: 'project-a', lastMoveAt: NOW - 10_000 }),
    ];
    const { panel } = build(sessions, runs);
    const led = programmeOf(panel, 'billing');
    expect(led.kind).toBe('led');
    expect(led.card.row.lastMoveAt).toBe(NOW - 30 * MIN);
    expect(led.lastMoveAt).toBe(NOW - 10_000);
    expect(led.kicker.lastMoveAt).toBe(led.lastMoveAt);
    // A second programme keeps its own card's move, which is its row's too.
    const second = programmeOf(panel, 'docs-sweep');
    expect(second.kicker.lastMoveAt).toBe(second.lastMoveAt);
    expect(second.kicker.lastMoveAt).toBe(second.card.row.lastMoveAt);
  });

  it('a second or orphan row takes its hue from the fleet\'s one hue map, a card carrying its runs or not', () => {
    const f = billing();
    // The orphan's runs sit on a project no tree card carries: no card's `hues` holds the slug.
    const runs = [...f.runs, ghostRun(10, 'port-api', 'ghost', { project: 'project-d' })];
    const { panel, tree } = build(f.sessions, runs);
    expect(tree.some((g) => g.hues.has('port-api'))).toBe(false);
    const fleet = fleetHues(runs);
    expect(fleet.get('port-api')).toBeDefined();
    expect(programmeOf(panel, 'port-api').kicker.hue).toBe(fleet.get('port-api'));
    // The cards' own entries are the fleet map's, so a card-carried slug reads the same hue either way.
    expect(programmeOf(panel, 'billing').kicker.hue).toBe(fleet.get('billing'));
    expect(tree.find((g) => g.hues.has('billing'))!.hues.get('billing')).toBe(fleet.get('billing'));
  });

  it('a card the panel did not touch is the tree\'s own card', () => {
    const f = billing();
    const { panel, tree } = build(f.sessions, f.runs);
    // project-c holds only a plain session no programme lifted: the same object, not a copy.
    expect(restRow(panel, 'project-c')).toBe(tree.find((g) => g.project === 'project-c'));
    // project-a and project-b each lost rows to billing, so they are rebuilt.
    expect(restRow(panel, 'project-a')).not.toBe(tree.find((g) => g.project === 'project-a'));
    expect(restRow(panel, 'project-b')).not.toBe(tree.find((g) => g.project === 'project-b'));
    // A card whose abroad changed is rebuilt too.
    const homed = f.runs.map((r) => (r.id === 3 ? { ...r, homeProject: 'project-c' } : r));
    const dead = build(swap(f.sessions, 'coord-a', DEAD), homed);
    expect(dead.tree.find((g) => g.project === 'project-c')!.abroad.map((r) => r.id)).toEqual([3]);
    expect(restRow(dead.panel, 'project-c')).not.toBe(dead.tree.find((g) => g.project === 'project-c'));
  });

  it('a card with no project in the list that the panel empties is an empty rest card, in the no-sessions section', () => {
    // `project-x` is in no list: the tree draws a card for the far worker alone, so once the live head lifts it, the grouping
    // step over the rest has no group for it, and the rest builds an empty one.
    const sessions = [coord('coord-a', 'project-a'), worker('k1', 'project-a'), worker('far', 'project-x')];
    const runs = [
      run(1, 'coord-a', 'k1', { program: 'billing', project: 'project-a' }),
      run(2, 'coord-a', 'far', { program: 'billing', project: 'project-x' }),
    ];
    const { panel, tree } = build(sessions, runs);
    expect(tree.find((g) => g.project === 'project-x')!.sessions.map((s) => s.id)).toEqual(['far']);
    const card = restRow(panel, 'project-x');
    expect(card).toBeDefined();
    expect(card).toMatchObject({ sessions: [], archived: [], released: [], attention: false, busy: 0, rows: [] });
    expect(splitNoSessions(panel.rest, NO_EXTRAS, null).noSessions.map((g) => g.project)).toContain('project-x');
    expect(splitNoSessions(panel.rest, NO_EXTRAS, null).listed.map((g) => g.project)).not.toContain('project-x');
  });

  it('restHeld: the open session is a rest row, or in a rest card\'s Released or Archived fold', () => {
    const f = billing();
    const released = { runId: 9, program: 'old', programTitle: null, claimedBy: 'coord-z', closedAt: 9, child: false };
    const sessions = [...f.sessions,
      sess('rel', 'project-c', { bucket: 'idle', releasedFrom: released }),
      sess('arc', 'project-c', { archivedAt: NOW - HOUR })];
    const held = (id: string | null): boolean => build(sessions, f.runs, { selectedId: id }).panel.restHeld;
    expect(held('plain')).toBe(true);
    expect(held('rel')).toBe(true);
    expect(held('arc')).toBe(true);
    expect(held('k1')).toBe(false);
    expect(held('far')).toBe(false);
    expect(held(null)).toBe(false);
  });

  it('restCount is the rest\'s rows at depth 0', () => {
    const f = billing();
    expect(build(f.sessions, f.runs).panel.restCount).toBe(1);
    expect(build(f.sessions, []).panel.restCount).toBe(5);
  });

  it('programmeNeeds: a row that asks, and nothing a programme does not draw', () => {
    const row = (s: FleetSession): FleetRow => ({ kind: 'session', depth: 0, session: s });
    expect(programmeNeeds([row(coord('c', 'project-a')), row(worker('w', 'project-a'))])).toBe(false);
    expect(programmeNeeds([row(coord('c', 'project-a')), row(worker('w', 'project-a', askOf('c')))])).toBe(true);
    expect(programmeNeeds([{ kind: 'pending', depth: 1, run: run(1, 'c', null) }])).toBe(false);
    expect(programmeNeeds([])).toBe(false);
  });

  it('the paused clock reads paused, not stalled', () => {
    const f = billing();
    const { panel } = build(f.sessions, [...f.runs, ghostRun(10, 'port-api', 'ghost', { lastMoveAt: NOW - 5 * HOUR })], { clock: clock({ paused: true }) });
    expect(programmeOf(panel, 'port-api').state).toBe('paused');
    expect(panel.programmesKept.map((p) => p.card.row.slug)).toEqual([]);
  });
});

// ─── Task 4b: the Status view draws every programme (call 5810) ─────────────────────────────────────────────────────────

/** The Status view over a fleet, called the way `FleetTable`'s Status mode will: the panel runs once and the caller passes
 *  its second and orphan rows (`kind !== 'led'`) to `statusView`, which runs no panel of its own. */
function statusOf(s: readonly FleetSession[], r: readonly RunSummary[], o: BuildOpts = {}) {
  const built = build(s, r, o);
  const others = [...built.panel.needs, ...built.panel.programmes].filter((p) => p.kind !== 'led');
  const clk = o.clock ?? clock();
  const groups = statusView(built.bound, built.tree, {}, o.selectedId ?? null, lookupIn(built.bound), o.frameSeen ?? true, clk, others);
  const group = (id: StatusViewGroup['id']): StatusViewGroup => groups.find((g) => g.id === id)!;
  return { ...built, groups, group, others };
}

/** What a programmes entry is, in a word a case can compare: a box by its lead's slug, a programme by its card's. */
const entryOf = (e: StatusProgramme): string => (e.kind === 'box' ? `box:${e.box.view.lead.slug}` : `${e.programme.kind}:${e.programme.card.row.slug}`);

describe("the Status view's programmes (left-panel-programme-first, Task 4b)", () => {
  it('an orphaned programme is in Programmes', () => {
    const f = billing();
    const at = NOW - 3 * HOUR;
    const { group, groups, others } = statusOf(f.sessions, [...f.runs, ghostRun(10, 'port-api', 'ghost', { lastMoveAt: at })]);
    expect(others.map((p) => p.kind)).toEqual(['orphan']);
    // Stalled ranks before billing's moving box, whatever the order the groups were built in.
    expect(group('programmes').programmes.map(entryOf)).toEqual(['orphan:port-api', 'box:billing']);
    const entry = group('programmes').programmes[0]!;
    expect(entry.kind === 'programme' && entry.programme).toBe(others[0]);
    expect(group('programmes').boxes.map((b) => b.view.lead.slug)).toEqual(['billing']);
    expect(group('programmes').count).toBe(2);
    expect(group('attention').programmes).toEqual([]);
    expect(groups.reduce((n, g) => n + g.programmes.length, 0)).toBe(2);
  });

  it('a second programme is in Programmes', () => {
    const sessions = [coord('coord-a', 'project-a'), worker('w1', 'project-a'), worker('w2', 'project-a'), worker('w3', 'project-a'),
      worker('w4', 'project-a')];
    const runs = [
      run(1, 'coord-a', 'w1', { program: 'billing', project: 'project-a', lastMoveAt: NOW - MIN }),
      run(2, 'coord-a', 'w2', { program: 'billing', project: 'project-a', lastMoveAt: NOW - MIN }),
      run(3, 'coord-a', 'w3', { program: 'billing', project: 'project-a', lastMoveAt: NOW - MIN }),
      run(4, 'coord-a', 'w4', { program: 'docs-sweep', project: 'project-a', lastMoveAt: NOW - 30 * MIN }),
    ];
    const { group, others } = statusOf(sessions, runs);
    expect(others.map((p) => p.kind)).toEqual(['second']);
    // Both move; the longest quiet first, so the second programme is above the box that leads billing.
    expect(group('programmes').programmes.map(entryOf)).toEqual(['second:docs-sweep', 'box:billing']);
    expect(group('programmes').count).toBe(2);
    // Its worker is a child of the box: never a row of its own.
    expect(group('idle').sessions.map((x) => x.id)).toEqual([]);
    expect(group('working').sessions.map((x) => x.id)).toEqual([]);
  });

  it('an orphan whose worker asks stays in Programmes, its worker a lone row in Needs you', () => {
    const sessions = [...billing().sessions, worker('ow', 'project-b', askOf('ghost'))];
    const runs = [...billing().runs, run(5, 'ghost', 'ow', { program: 'search-index', project: 'project-b', lastMoveAt: NOW - MIN })];
    const { group, others } = statusOf(sessions, runs);
    expect(others.map((p) => [p.kind, p.card.row.slug, p.state])).toEqual([['orphan', 'search-index', 'moving']]);
    expect(group('programmes').programmes.map(entryOf).sort()).toEqual(['box:billing', 'orphan:search-index']);
    expect(group('attention').programmes).toEqual([]);
    expect(group('attention').sessions.map((x) => x.id)).toEqual(['ow']);
    expect(group('attention')).toMatchObject({ count: 1, held: true });
    expect(group('programmes').sessions).toEqual([]);
  });

  it('statusKept: a closed Programmes group keeps a stalled box, a stalled orphan and a programme drawing the open session (fix round 1, F2)', () => {
    const sessions = [...billing().sessions, coord('coord-s', 'project-b'), worker('s1', 'project-b')];
    const runs = [
      ...billing().runs,
      run(4, 'coord-s', 's1', { program: 'search-index', project: 'project-b', lastMoveAt: NOW - 5 * HOUR }),
      ghostRun(10, 'port-api', 'ghost', { lastMoveAt: NOW - 5 * HOUR }),
      ghostRun(11, 'docs-sweep', 'ghost-2', { lastMoveAt: NOW - MIN }),
    ];
    const keptOf = (o: BuildOpts = {}): string[] => {
      const { group, panel } = statusOf(sessions, runs, o);
      return statusKept(group('programmes').programmes, panel.programmesKept, o.selectedId ?? null).map(entryOf);
    };
    // The group draws four; closed, only the stalled box and the stalled orphan stay, in the group's own order.
    const all = statusOf(sessions, runs).group('programmes').programmes.map(entryOf);
    expect([...all].sort()).toEqual(['box:billing', 'box:search-index', 'orphan:docs-sweep', 'orphan:port-api']);
    expect(keptOf().sort()).toEqual(['box:search-index', 'orphan:port-api']);
    // The open session is in billing's box: that moving box is kept too. The moving orphan never is.
    expect(keptOf({ selectedId: 'k1' }).sort()).toEqual(['box:billing', 'box:search-index', 'orphan:port-api']);
    // Nothing kept by the panel: only the box the box model reads stalled is drawn (last fix round, F3). A pause reads
    // every programme paused, not stalled.
    expect(statusKept(statusOf(sessions, runs).group('programmes').programmes, [], null).map(entryOf)).toEqual(['box:search-index']);
    expect(keptOf({ clock: clock({ paused: true }) })).toEqual([]);
  });

  it('statusKept: a closed Programmes group keeps a stalled gone box whose own-card worker asks (last fix round, F3)', () => {
    // The two models rank this programme apart, by design: the box model reads a gone box by its coordinator's own ask
    // only, so it stalls and sits in Programmes; the panel ranks the programme by the rows it draws, so the asking worker
    // puts it in Needs you, out of the panel's kept set. A closed fold still keeps the stalled box.
    const f = billing();
    const dead = swap(swap(f.sessions, 'coord-a', DEAD), 'k1', askOf('coord-a'));
    const runs = f.runs.map((r) => ({ ...r, lastMoveAt: NOW - 5 * HOUR }));
    const { group, panel } = statusOf(dead, runs);
    const box = group('programmes').boxes.find((b) => b.view.coordinatorId === 'coord-a');
    expect(box).toMatchObject({ gone: true, state: 'stalled' });
    expect(slugsOf(panel.needs)).toEqual(['billing']);
    expect(panel.programmesKept).toEqual([]);
    expect(group('programmes').programmes.map(entryOf)).toEqual(['box:billing']);
    expect(statusKept(group('programmes').programmes, panel.programmesKept, null).map(entryOf)).toEqual(['box:billing']);
  });

  it('statusKept: a closed Programmes group keeps a gone box that draws the open session, moving or paused (wave 270, K1)', () => {
    // Review 6283 F1: the same two-model split as F3, but the box moves. The panel ranks billing in Needs you for k1's ask,
    // so its kept set is empty; the box sits in Programmes, moving, and draws the open dead coordinator. The fold keeps it
    // because the box draws the open session, read from the box itself.
    const f = billing();
    const dead = swap(swap(f.sessions, 'coord-a', DEAD), 'k1', askOf('coord-a'));
    const { group, panel } = statusOf(dead, f.runs, { selectedId: 'coord-a' });
    expect(group('programmes').boxes.find((b) => b.view.coordinatorId === 'coord-a')).toMatchObject({ gone: true, state: 'moving' });
    expect(slugsOf(panel.needs)).toEqual(['billing']);
    expect(panel.programmesKept).toEqual([]);
    expect(statusKept(group('programmes').programmes, panel.programmesKept, 'coord-a').map(entryOf)).toEqual(['box:billing']);
    // Paused: the same box reads paused, not stalled, and is kept all the same.
    const p = statusOf(dead, f.runs, { selectedId: 'coord-a', clock: clock({ paused: true }) });
    expect(p.group('programmes').boxes.find((b) => b.view.coordinatorId === 'coord-a')).toMatchObject({ gone: true, state: 'paused' });
    expect(statusKept(p.group('programmes').programmes, p.panel.programmesKept, 'coord-a').map(entryOf)).toEqual(['box:billing']);
    // No open session, or one no box in the group draws (k1 is a lone row in Needs you): what main kept, nothing here.
    expect(statusKept(group('programmes').programmes, panel.programmesKept, null)).toEqual([]);
    expect(statusKept(group('programmes').programmes, panel.programmesKept, 'k1')).toEqual([]);
    // A live box whose open child is in its tray only because it is open: kept by the open-session arm alone (the panel's
    // kept list passed empty), so an arm that compared the coordinator only is caught.
    const live = statusOf(f.sessions, f.runs, { selectedId: 'k2' });
    expect(statusKept(live.group('programmes').programmes, [], 'k2').map(entryOf)).toEqual(['box:billing']);
  });

  it('boxDraws: a box draws its coordinator, then its tray; the group acks what its boxes draw (wave 270, K1)', () => {
    const f = billing();
    const { group } = statusOf(f.sessions, f.runs, { selectedId: 'k2' });
    const box = group('programmes').boxes.find((b) => b.view.coordinatorId === 'coord-a')!;
    expect(boxDraws(box).map((s) => s.id)).toEqual(['coord-a', 'k2']);
    // A pin, not proof: `seen` reads `boxDraws`, so this holds by construction (the status-programmes door cases are the proof).
    const g = group('programmes');
    expect(g.seen.map((s) => s.id)).toEqual([...g.boxes.flatMap(boxDraws), ...g.sessions].map((s) => s.id));
  });

  it('two boxes with no known move keep card order', () => {
    const sessions = [coord('coord-a', 'project-a'), worker('wa', 'project-a'), coord('coord-b', 'project-b'), worker('wb', 'project-b'),
      coord('coord-c', 'project-c'), worker('wc', 'project-c')];
    // Three titles in an order that is neither ascending nor descending, so a title tie in either direction would reorder
    // the boxes away from card order (mutations M11a and M11a2).
    const runs = [
      // An absent `lastMoveAt` is an older server: no move is known (`runLastMove`).
      run(1, 'coord-a', 'wa', { program: 'search-index', programTitle: 'Search index', project: 'project-a' }),
      run(2, 'coord-b', 'wb', { program: 'billing', programTitle: 'Billing', project: 'project-b' }),
      run(3, 'coord-c', 'wc', { program: 'port-api', programTitle: 'Port the API', project: 'project-c' }),
    ];
    const { group, boxes, tree } = statusOf(sessions, runs);
    expect(boxes.boxes.map((b) => b.view.lastMoveAt)).toEqual([null, null, null]);
    expect(boxes.boxes.map((b) => b.view.coordinatorId)).toEqual(['coord-a', 'coord-b', 'coord-c']);
    const inTree = tree.flatMap((g) => g.rows).flatMap((r) => (r.kind === 'session' && r.depth === 0 && r.session.role === 'coordinator' ? [r.session.id] : []));
    expect(group('programmes').programmes.map((e) => (e.kind === 'box' ? e.box.view.coordinatorId : null))).toEqual(inTree);
    // With no second or orphan row, the entries are the group's boxes, in the order `boxes` has.
    expect(group('programmes').programmes).toEqual(group('programmes').boxes.map((box) => ({ kind: 'box', box })));
  });
});

// ─── the property cases ─────────────────────────────────────────────────────────────────────────────────────────────

/** Mulberry32: a seeded generator, so a failing fleet is the one named in the failure. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SLUGS = ['billing', 'search-index', 'port-api', 'docs-sweep'] as const;
const OPEN_STATES = ['dispatched', 'working', 'awaiting-review', 'merging'] as const;
const COORD_KINDS = ['alive', 'alive', 'alive', 'dead', 'unknown', 'missing', 'archived', 'released'] as const;
/** What the server writes on a workspace released from a closed run (`ReleasedFrom`): a released coordinator is a coordinator
 *  row carrying it, idle, so it sits in its card's Released fold and is no row of the tree. */
const RELEASED_FROM: NonNullable<FleetSession['releasedFrom']> = {
  runId: 900, program: 'old-run', programTitle: null, claimedBy: null, closedAt: NOW - HOUR, child: false,
};

/** A fleet of coordinators alive, dead, unknown, missing, archived and released; a coordinator nested under another's run; a slug two
 *  coordinators lead; workers here, far and placed by the coordinator; pending spawns; asking and plain rows. */
function generated(seed: number): { sessions: FleetSession[]; runs: RunSummary[] } {
  const rand = rng(seed);
  const int = (n: number): number => Math.floor(rand() * n);
  const pick = <T,>(xs: readonly T[]): T => xs[int(xs.length)]!;
  const chance = (p: number): boolean => rand() < p;
  const sessions: FleetSession[] = [];
  const runs: RunSummary[] = [];
  const coords = Array.from({ length: 1 + int(4) }, (_, i) => ({ id: `coord-${i}`, project: pick(PROJECTS), kind: pick(COORD_KINDS) }));
  for (const c of coords) {
    const ask: Partial<FleetSession> = chance(0.15) ? askOf(c.id) : {};
    if (c.kind === 'missing') continue;
    sessions.push(c.kind === 'dead' ? coord(c.id, c.project, DEAD)
      : c.kind === 'unknown' ? coord(c.id, c.project, { presence: 'unknown', ...ask })
        : c.kind === 'archived' ? sess(c.id, c.project, { role: 'coordinator', archivedAt: NOW - HOUR })
          : c.kind === 'released'
            ? coord(c.id, c.project, { bucket: 'idle', status: 'idle', releasedFrom: RELEASED_FROM })
            : coord(c.id, c.project, ask));
  }
  let workers = 0;
  let runId = 1;
  coords.forEach((c, i) => {
    for (const slug of new Set([pick(SLUGS), ...(chance(0.4) ? [pick(SLUGS)] : [])])) {
      for (let n = 1 + int(3); n > 0; n -= 1) {
        const how = pick(['near', 'near', 'far', 'cross', 'spawn', 'planned', 'nested'] as const);
        let sessionId: string | null = null;
        let project = c.project;
        const over: Partial<RunSummary> = {};
        if (how === 'near' || how === 'far' || how === 'cross') {
          sessionId = `w-${workers++}`;
          project = how === 'near' ? c.project : pick(PROJECTS.filter((p) => p !== c.project));
          const ask: Partial<FleetSession> = chance(0.3) ? askOf(c.id) : chance(0.15) ? { bucket: 'done' } : {};
          sessions.push(worker(sessionId, project, { ...ask, ...(how === 'cross' ? { boardProject: c.project } : {}) }));
        } else if (how === 'spawn') {
          over.state = 'planned';
          over.dispatchStartedAt = NOW - MIN;
        } else if (how === 'planned') {
          over.state = 'planned';
        } else {
          // A coordinator that works another's run: nested under it unless it has workers of its own on its card.
          const target = coords.slice(i + 1).find((t) => t.kind !== 'missing' && !runs.some((r) => r.sessionId === t.id));
          if (target === undefined) continue;
          sessionId = target.id;
        }
        if (over.state === undefined) over.state = pick(OPEN_STATES);
        if (chance(0.7)) over.lastMoveAt = NOW - int(300) * MIN;
        if (chance(0.2)) over.homeProject = pick(PROJECTS);
        runs.push(run(runId++, c.id, sessionId, { program: slug, project, ...over }));
      }
    }
  });
  for (let i = int(5); i > 0; i -= 1) sessions.push(sess(`plain-${i}`, pick(PROJECTS), chance(0.3) ? askOf('none') : { bucket: 'idle' }));
  return { sessions, runs };
}

const SEEDS = Array.from({ length: 400 }, (_, i) => i + 1);

/** The parent of every row of a list of cards: the head before it, `null` for a top-level row. */
function placeOf(groups: readonly FleetTreeGroup[]): Map<string, { project: string; depth: number; parent: string | null }> {
  const out = new Map<string, { project: string; depth: number; parent: string | null }>();
  for (const g of groups) {
    let head: string | null = null;
    for (const r of g.rows) {
      const key = fleetRowKey(r);
      if (r.depth === 0) head = key;
      out.set(key, { project: g.project, depth: r.depth, parent: r.depth === 0 ? null : head });
    }
  }
  return out;
}

describe('programmePanel over generated fleets', () => {
  const coverage: Record<string, number> = {};
  const saw = (what: string, when: boolean): void => { if (when) coverage[what] = (coverage[what] ?? 0) + 1; };

  it('the panel partitions the full tree', () => {
    for (const seed of SEEDS) {
      const { sessions, runs } = generated(seed);
      const ids = sessions.map((s) => s.id);
      const { panel, tree, bound } = build(sessions, runs, { prefs: openAll(ids) });
      const label = `seed ${seed}`;
      const treeKeys = tree.flatMap((g) => g.rows.map(fleetRowKey)).sort();
      const led = [...panel.needs, ...panel.programmes];
      const drawn = [
        ...led.flatMap((p) => rowKeys(p.rows)),
        ...panel.needsLone.map((l) => fleetRowKey(l.row)),
        ...panel.rest.flatMap((g) => g.rows.map(fleetRowKey)),
      ].sort();
      // Every tree row is drawn exactly once.
      expect(drawn, label).toEqual(treeKeys);
      // Every rest row keeps its card, its depth and its parent; the cards keep the tree's order.
      expect(panel.rest.map((g) => g.project), label).toEqual(tree.map((g) => g.project));
      const was = placeOf(tree);
      for (const [key, at] of placeOf(panel.rest)) expect(at, `${label} ${key}`).toEqual(was.get(key));
      // No rest row has a child lifted away, and a lifted row's parent is lifted with it.
      const inRest = new Set(panel.rest.flatMap((g) => g.rows.map(fleetRowKey)));
      for (const [key, at] of was) if (at.depth === 1 && !inRest.has(key)) expect(inRest.has(at.parent!), `${label} ${key}`).toBe(false);
      // A card's facts read what is left in it.
      for (const g of panel.rest) {
        expect(new Set(sessionIds(g.rows)), `${label} ${g.project}`).toEqual(new Set(g.sessions.map((s) => s.id)));
        expect(g.attention, `${label} ${g.project} attention`).toBe(g.sessions.some((s) => s.bucket === 'attention'));
      }
      expect(panel.restCount, label).toBe(panel.rest.reduce((n, g) => n + g.rows.filter((r) => r.depth === 0).length, 0));
      // Each card of the board has a row.
      const slugs = new Set(led.map((p) => p.card.row.slug));
      for (const c of build(sessions, runs).cards) expect(slugs.has(c.row.slug), `${label} ${c.row.slug}`).toBe(true);

      saw('led', led.some((p) => p.kind === 'led'));
      saw('second', led.some((p) => p.kind === 'second'));
      saw('orphan', led.some((p) => p.kind === 'orphan'));
      saw('gone head', led.some((p) => p.box?.gone === true && p.kind === 'led'));
      saw('shared slug', led.filter((p) => p.kind === 'led').some((p, i, all) => all.findIndex((q) => q.card.row.slug === p.card.row.slug) !== i));
      saw('nested coordinator', tree.some((g) => g.rows.some((r) => r.kind === 'session' && r.depth === 1
        && runs.some((x) => x.claimedBy === r.session.id))));
      saw('far member drawn', led.some((p) => p.kind === 'led' && p.box?.gone === false
        && p.rows.some((r) => r.kind === 'session' && !p.treeCard!.rows.some((x) => fleetRowKey(x) === fleetRowKey(r)))));
      saw('spawn drawn', led.some((p) => p.rows.some((r) => r.kind === 'pending')));
      saw('needs programme', panel.needs.length > 0);
      saw('lone asking', panel.needsLone.length > 0);
      saw('far worker left in rest', panel.rest.some((g) => g.rows.some((r) => r.kind === 'session' && r.depth === 0
        && runs.some((x) => x.sessionId === r.session.id && led.some((p) => p.box?.gone === true && p.box.view.coordinatorId === x.claimedBy)))));
      saw('released coordinator', led.some((p) => p.kind === 'orphan' && p.card.open.some((r) => bound.some((s) =>
        s.id === r.claimedBy && s.releasedFrom !== null && s.releasedFrom !== undefined))));
      saw('plain', bound.some((s) => s.id.startsWith('plain-')));
      saw('no programme', panel.lead === 'projects');
    }
    for (const what of ['led', 'second', 'orphan', 'gone head', 'shared slug', 'nested coordinator', 'far member drawn', 'spawn drawn',
      'needs programme', 'lone asking', 'far worker left in rest', 'released coordinator', 'plain']) {
      expect(coverage[what] ?? 0, `the generator never produced: ${what}`).toBeGreaterThan(0);
    }
  });

  it('every asking row shows once under Needs you', () => {
    for (const prefs of [NO_ROLLUP_PREFS, undefined]) {
      for (const seed of SEEDS) {
        const { sessions, runs } = generated(seed);
        const { panel, bound } = build(sessions, runs, { prefs: prefs ?? openAll(sessions.map((s) => s.id)) });
        if (panel.lead === 'projects') continue;
        const label = `seed ${seed}${prefs === undefined ? ' (open)' : ''}`;
        const shown = (id: string): number =>
          panel.needsLone.filter((l) => l.row.kind === 'session' && l.row.session.id === id).length
          + panel.needs.reduce((n, p) => n + sessionIds(p.rows).filter((x) => x === id).length, 0);
        for (const s of bound.filter((x) => x.bucket === 'attention')) expect(shown(s.id), `${label} ${s.id}`).toBe(1);
        // A programme outside Needs you draws no asking row.
        for (const p of panel.programmes) {
          for (const r of p.rows) if (r.kind === 'session') expect(r.session.bucket, `${label} ${p.card.row.slug}`).not.toBe('attention');
        }
      }
    }
  });

  it("every asking row shows once under the Status view's Needs you", () => {
    for (const seed of SEEDS) {
      const { sessions, runs } = generated(seed);
      const { group, groups, bound } = statusOf(sessions, runs);
      const label = `seed ${seed}`;
      const needsYou = group('attention');
      // What Needs you draws: its lone rows, and each box's coordinator and tray.
      const shown = (id: string): number =>
        needsYou.sessions.filter((x) => x.id === id).length
        + needsYou.boxes.reduce((n, b) => n + [b.view.coordinator.id, ...sessionIds(b.tray.rows)].filter((x) => x === id).length, 0);
      for (const s of bound.filter((x) => x.bucket === 'attention')) expect(shown(s.id), `${label} ${s.id}`).toBe(1);
      // A second or orphan row never needs you; nor does a programmes entry anywhere draw an asking session.
      expect(needsYou.programmes.every((e) => e.kind === 'box'), label).toBe(true);
      expect(needsYou.programmes.length, label).toBe(needsYou.boxes.length);
      expect(needsYou.count, label).toBe(needsYou.programmes.length + needsYou.sessions.length);
      for (const g of groups) {
        expect(g.count, `${label} ${g.id}`).toBe(g.programmes.length + g.sessions.length);
        expect(g.programmes.filter((e) => e.kind === 'box').map((e) => (e as { box: unknown }).box), `${label} ${g.id}`).toEqual(g.boxes);
      }
    }
  });
});
