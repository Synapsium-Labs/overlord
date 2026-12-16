// The programme box's decider (Task G2): which rows of a project card make up a coordinator's box, its lead
// programme, its progress, its hue, its state and its movement words. Pure, skin-independent; the card that draws it
// is pinned in `programme-box-card.test.tsx`.
import { describe, expect, it } from 'vitest';
import type { FleetSession, ProgrammeRow, RunSummary } from '../../shared/api';
import { cardsOf, fleetTree } from '../src/fleet/fleetTree';
import { nestFleet } from '../src/fleet/nestFleet';
import {
  PROG_HUES, assignHues, boxNeeds, boxOrder, boxState, fleetHues, motionState, foldedCard, movementWords, nextProgrammeStallBoundary,
  nextStallBoundary, programmeBoxes, programmeProgress, rankBoxes, reposOf, reposWords, type BoxState, type ProgrammeBoxView,
} from '../src/fleet/programmeBoxes';
import { runCard, runLastMove } from '../src/fleet/runWords';
import { HOUR, MIN, NOW, asking, run, sess } from './rollupFixture';
import { withRunBinding } from './runBindingFixture';

const coord = sess('coord', 'project-c', { role: 'coordinator', status: 'busy', bucket: 'working' });
const kid = (id: string, over: Partial<FleetSession> = {}): FleetSession => sess(id, 'project-c', { role: 'child', ...over });

/** project-c's card: its rows nested exactly as the fleet tree nests them, its runs split as the tree splits them (the
 *  worker renders here, or on another card), and the fleet's one hue map. */
const boxesOf = (
  sessions: FleetSession[], runs: RunSummary[], lastMoveOf: (r: RunSummary) => number | null = () => null,
): ReturnType<typeof programmeBoxes> => {
  sessions = withRunBinding(sessions, runs);
  const cards = cardsOf(sessions);
  const here = runs.filter((r) => runCard(r, cards) === 'project-c');
  const far = runs.filter((r) => runCard(r, cards) !== 'project-c');
  return programmeBoxes(nestFleet(sessions, here), here, far, lastMoveOf, fleetHues(runs));
};

const only = (b: ReturnType<typeof programmeBoxes>): ProgrammeBoxView => {
  expect(b.boxes).toHaveLength(1);
  return b.boxes[0]!;
};

const view = (over: Partial<ProgrammeBoxView> = {}): ProgrammeBoxView => ({
  coordinatorId: 'coord', coordinator: coord,
  lead: { slug: 'port-api', title: 'Port the API', hue: 'blue' }, more: 0,
  progress: { wave: 1, waveOf: 3 }, children: [], abroad: [], lastMoveAt: null, waiting: null, repos: [], ...over,
});

describe('assignHues', () => {
  it('pins the preferred hue to FNV-1a 32-bit of the slug, modulo 4', () => {
    // FNV-1a('port-api') = 0xe8a2d4eb (3: blue), ('billing') = 0x417000dc (0: cyan), ('docs-site') = 0x6d9561a6
    // (2: magenta), ('checkout-revamp') = 0x948fe9d5 (1: violet): one of each, so none collides.
    const m = assignHues(['port-api', 'billing', 'docs-site', 'checkout-revamp']);
    expect(Object.fromEntries(m)).toEqual({ 'port-api': 'blue', billing: 'cyan', 'docs-site': 'magenta', 'checkout-revamp': 'violet' });
    expect(PROG_HUES).toEqual(['cyan', 'violet', 'magenta', 'blue']);
  });

  it('is stable across calls and input order', () => {
    const a = assignHues(['search-index', 'billing', 'port-api']);
    const b = assignHues(['port-api', 'search-index', 'billing']);
    expect(Object.fromEntries(a)).toEqual(Object.fromEntries(b));
    expect(Object.fromEntries(assignHues(['billing', 'port-api', 'search-index']))).toEqual(Object.fromEntries(a));
  });

  it('gives two slugs that share an FNV bucket different hues: the later in slug order takes the next free one', () => {
    // 'billing' and 'search-index' both hash to cyan.
    expect(assignHues(['search-index']).get('search-index')).toBe('cyan');
    expect(assignHues(['billing']).get('billing')).toBe('cyan');
    const m = assignHues(['search-index', 'billing']);
    expect(m.get('billing')).toBe('cyan');
    expect(m.get('search-index')).toBe('violet');
  });

  it('repeats exactly one hue for five slugs', () => {
    const m = assignHues(['port-api', 'billing', 'docs-site', 'checkout-revamp', 'search-index']);
    const counts = new Map<string, number>();
    for (const h of m.values()) counts.set(h, (counts.get(h) ?? 0) + 1);
    expect([...counts.values()].sort()).toEqual([1, 1, 1, 2]);
    // Every hue taken, the fifth falls back to its preferred hue.
    expect(m.get('search-index')).toBe('cyan');
  });
});

describe('programmeBoxes', () => {
  it('gives a coordinator with three children one box whose children are those three', () => {
    const kids = [kid('w1'), kid('w2'), kid('w3')];
    const b = only(boxesOf([coord, ...kids], kids.map((k, i) => run(10 + i, 'coord', k.id))));
    expect(b.coordinatorId).toBe('coord');
    expect(b.coordinator.id).toBe('coord');
    expect(b.children.map((r) => (r.kind === 'session' ? r.session.id : `spawn:${r.run.id}`))).toEqual(['w1', 'w2', 'w3']);
    expect(b.lead).toMatchObject({ slug: 'port-api', title: 'Port the API' });
    expect(b.more).toBe(0);
  });

  it('gives a coordinator holding runs of two programmes one box, led by the programme with more work runs', () => {
    const kids = [kid('w1'), kid('w2'), kid('w3')];
    const runs = [
      run(10, 'coord', 'w1', { program: 'billing', programTitle: 'Billing' }),
      run(11, 'coord', 'w2'),
      run(12, 'coord', 'w3'),
    ];
    const r = boxesOf([coord, ...kids], runs);
    const b = only(r);
    expect(b.more).toBe(1);
    expect(b.lead.slug).toBe('port-api');
    expect(b.children).toHaveLength(3);
    expect(r.hues.get('billing')).toBeDefined();
    expect(r.hues.get('billing')).not.toBe(r.hues.get('port-api'));
  });

  it('breaks a tie between two programmes toward the newest run', () => {
    const kids = [kid('w1'), kid('w2')];
    const runs = [run(10, 'coord', 'w1'), run(11, 'coord', 'w2', { program: 'billing', programTitle: 'Billing' })];
    expect(only(boxesOf([coord, ...kids], runs)).lead.slug).toBe('billing');
  });

  it('does not count a review run toward the lead or the progress', () => {
    const kids = [kid('w1'), kid('r1'), kid('r2')];
    const runs = [
      run(10, 'coord', 'w1', { wave: 2, waveOf: 6 }),
      run(11, 'coord', 'r1', { program: 'billing', kind: 'review', wave: 5, waveOf: 6 }),
      run(12, 'coord', 'r2', { program: 'billing', kind: 'review', wave: 5, waveOf: 6 }),
      run(13, 'coord', null, { kind: 'review', wave: 3, waveOf: 6, state: 'planned' }),
    ];
    const b = only(boxesOf([coord, ...kids], runs));
    expect(b.lead.slug).toBe('port-api');
    expect(b.progress).toEqual({ wave: 2, waveOf: 6 });
  });

  it('takes the furthest work wave of the lead, and a null total when it declared none', () => {
    const kids = [kid('w1'), kid('w2')];
    const runs = [run(10, 'coord', 'w1', { wave: 3, waveOf: null }), run(11, 'coord', 'w2', { wave: 62, waveOf: null })];
    expect(only(boxesOf([coord, ...kids], runs)).progress).toEqual({ wave: 62, waveOf: null });
  });

  it('sends a worker whose coordinator is on another card to elsewhere, not lone', () => {
    const far = sess('w9', 'project-b', { role: 'child' });
    const lone = sess('l1', 'project-b');
    const r = boxesOf([far, lone], [run(20, 'coord', 'w9', { project: 'project-b' })]);
    expect(r.boxes).toEqual([]);
    expect(r.elsewhere.map((x) => (x.kind === 'session' ? x.session.id : ''))).toEqual(['w9']);
    expect(r.lone.map((x) => (x.kind === 'session' ? x.session.id : ''))).toEqual(['l1']);
    expect(r.hues.get('port-api')).toBe('blue');
  });

  it('sends a spawn whose coordinator is not on this card to elsewhere', () => {
    const r = boxesOf([sess('l1', 'project-b')], [run(21, 'coord', null, { state: 'planned', dispatchStartedAt: NOW - MIN })]);
    expect(r.elsewhere.map((x) => x.kind)).toEqual(['pending']);
    expect(r.lone).toHaveLength(1);
  });

  it('keeps a coordinator with no open run in lone, as an ordinary row', () => {
    const r = boxesOf([coord, sess('l1', 'project-c')], []);
    expect(r.boxes).toEqual([]);
    expect(r.lone.map((x) => (x.kind === 'session' ? x.session.id : ''))).toEqual(['coord', 'l1']);
  });

  it('makes a coordinator whose only open run has no worker yet a box, its spawn in the tray', () => {
    const r = boxesOf([coord], [run(22, 'coord', null, { state: 'planned', dispatchStartedAt: NOW - MIN })]);
    expect(only(r).children.map((x) => x.kind)).toEqual(['pending']);
    expect(r.lone).toEqual([]);
  });

  it('lists a claimed run whose worker is on another card as the box\'s abroad, never as a child', () => {
    const kids = [kid('w1')];
    const runs = [run(10, 'coord', 'w1'), run(30, 'coord', 'far', { project: 'project-b', wave: 5 })];
    const b = only(boxesOf([coord, ...kids], runs));
    expect(b.children).toHaveLength(1);
    expect(b.abroad.map((r) => r.id)).toEqual([30]);
  });

  it('lists no abroad line for a claimed run whose worker reaches this card without being a row of it', () => {
    // Its worker sits in this card's Released or Archived fold, or is gone with this card's project: `runCard` answers
    // this card, so it renders on no other one.
    const b = only(boxesOf([coord, kid('w1')], [run(10, 'coord', 'w1'), run(31, 'coord', 'ghost', { wave: 2 })]));
    expect(b.abroad).toEqual([]);
  });

  it('keeps the parent role of a coordinator that is also another coordinator\'s worker (nestFleet rule 4)', () => {
    const sub = kid('sub', { role: 'coordinator' });
    const runs = [run(10, 'coord', 'sub'), run(11, 'sub', 'w1'), run(12, 'coord', 'w2')];
    const r = boxesOf([coord, sub, kid('w1'), kid('w2')], runs);
    expect(r.boxes.map((b) => b.coordinatorId)).toEqual(['coord', 'sub']);
    expect(r.boxes[0]!.abroad).toEqual([]);
  });

  it('takes lastMoveAt as the newest move over the coordinator\'s open runs, and null when no move is known', () => {
    const kids = [kid('w1'), kid('w2')];
    const runs = [run(10, 'coord', 'w1'), run(11, 'coord', 'w2'), run(30, 'coord', 'far', { project: 'project-b' })];
    expect(only(boxesOf([coord, ...kids], runs)).lastMoveAt).toBeNull();
    const moves = new Map([[10, NOW - 3 * HOUR], [11, null], [30, NOW - 20 * MIN]]);
    expect(only(boxesOf([coord, ...kids], runs, (r) => moves.get(r.id) ?? null)).lastMoveAt).toBe(NOW - 20 * MIN);
  });

  it('names the lead run\'s wait when it is awaiting review or merging', () => {
    const kids = [kid('w1'), kid('w2')];
    const waitingOn = (state: RunSummary['state']): ProgrammeBoxView['waiting'] =>
      only(boxesOf([coord, ...kids], [run(10, 'coord', 'w1'), run(11, 'coord', 'w2', { wave: 2, state })])).waiting;
    expect(waitingOn('awaiting-review')).toBe('awaiting-review');
    expect(waitingOn('merging')).toBe('merging');
    expect(waitingOn('working')).toBeNull();
  });

  it('says a box needs the operator when its coordinator or a child is the operator\'s ask', () => {
    const kids = [kid('w1', asking()), kid('w2')];
    const runs = [run(10, 'coord', 'w1'), run(11, 'coord', 'w2')];
    expect(boxNeeds(only(boxesOf([coord, ...kids], runs)))).toBe(true);
    expect(boxNeeds(only(boxesOf([coord, kid('w1'), kid('w2')], runs)))).toBe(false);
    const askingCoord = sess('coord', 'project-c', { role: 'coordinator', ...asking() });
    expect(boxNeeds(only(boxesOf([askingCoord, kid('w1'), kid('w2')], runs)))).toBe(true);
  });
});

describe('fleetTree\'s cross-card run index (`claimed`)', () => {
  it('gives a card the runs its sessions claim whose worker renders on another card, and no other', () => {
    const c = sess('coord', 'project-d', { role: 'coordinator' });
    const near = sess('w1', 'project-d', { role: 'child' });
    const far = sess('w9', 'project-c', { role: 'child' });
    const runs = [run(10, 'coord', 'w1', { project: 'project-d' }), run(30, 'coord', 'w9', { project: 'project-c' })];
    const tree = fleetTree(withRunBinding([c, near, far], runs), [], runs);
    const card = (p: string) => tree.find((g) => g.project === p)!;
    expect(card('project-d').claimed.map((r) => r.id)).toEqual([30]);
    expect(card('project-d').runs.map((r) => r.id)).toEqual([10]);
    expect(card('project-c').claimed).toEqual([]);
    expect(card('project-c').runs.map((r) => r.id)).toEqual([30]);
    // The card's box reads both lists: the far worker is its abroad, never a second copy of its row.
    const d = card('project-d');
    expect(only(programmeBoxes(d.rows, d.runs, d.claimed, () => null, d.hues)).abroad.map((r) => r.id)).toEqual([30]);
  });
});

describe('one programme, one hue across the fleet', () => {
  // project-d holds billing's and search-index's coordinators (one FNV bucket, cyan); search-index's worker renders on
  // project-c; docs-site's coordinator and worker are on project-e.
  const sessions = [
    sess('coord-b', 'project-d', { role: 'coordinator' }), sess('wb', 'project-d', { role: 'child' }),
    sess('coord-s', 'project-d', { role: 'coordinator' }), sess('ws', 'project-c', { role: 'child' }),
    sess('coord-e', 'project-e', { role: 'coordinator' }), sess('we', 'project-e', { role: 'child' }),
    sess('we2', 'project-e', { role: 'child' }),
  ];
  const runs = [
    run(40, 'coord-b', 'wb', { program: 'billing', project: 'project-d' }),
    run(41, 'coord-s', 'ws', { program: 'search-index', project: 'project-c' }),
    run(42, 'coord-e', 'we', { program: 'docs-site', project: 'project-e' }),
  ];
  const huesOf = (rs: RunSummary[]) => new Map(fleetTree(withRunBinding(sessions, rs), [], rs).map((g) => [g.project, Object.fromEntries(g.hues)]));

  it('assigns the hues once over every open programme in the runs frame', () => {
    expect(Object.fromEntries(fleetHues(runs))).toEqual(Object.fromEntries(assignHues(['billing', 'search-index', 'docs-site'])));
    const cards = huesOf(runs);
    expect(cards.get('project-d')!['search-index']).toBe(cards.get('project-c')!['search-index']);
    expect(cards.get('project-d')!['search-index']).not.toBe(cards.get('project-d')!.billing);
  });

  it('hands each card only its own programmes\' entries', () => {
    const cards = huesOf(runs);
    expect(Object.keys(cards.get('project-d')!).sort()).toEqual(['billing', 'search-index']);
    expect(Object.keys(cards.get('project-c')!)).toEqual(['search-index']);
    expect(Object.keys(cards.get('project-e')!)).toEqual(['docs-site']);
  });

  it('keeps a programme\'s hue when another card\'s programmes change, while the fleet\'s set of programmes holds', () => {
    const before = huesOf(runs);
    // project-e gains a second docs-site worker and its first moves on a wave: the fleet's set is unchanged.
    const after = huesOf([...runs.slice(0, 2), { ...runs[2]!, wave: 2 }, run(43, 'coord-e', 'we2', { program: 'docs-site', project: 'project-e' })]);
    expect(after.get('project-d')).toEqual(before.get('project-d'));
    expect(after.get('project-c')).toEqual(before.get('project-c'));
    // A programme that opens on project-e changes the fleet's set, and the map follows that set, nothing else.
    const opened = [...runs, run(44, 'coord-e', 'we2', { program: 'port-api', project: 'project-e' })];
    expect(huesOf(opened).get('project-d')).toEqual(
      Object.fromEntries(['billing', 'search-index'].map((p) => [p, fleetHues(opened).get(p)])));
  });
});

describe('boxState', () => {
  const quiet = 7_200_000;

  it('lets attention win over every other state', () => {
    const b = view({ lastMoveAt: NOW - 5 * HOUR });
    expect(boxState(b, true, NOW, quiet, true)).toBe('needs');
    expect(boxState(b, true, NOW, quiet, false)).toBe('needs');
  });

  it('lets paused win over stalled', () => {
    expect(boxState(view({ lastMoveAt: NOW - 5 * HOUR }), false, NOW, quiet, true)).toBe('paused');
  });

  it('stalls at the quiet threshold, not a millisecond before', () => {
    expect(boxState(view({ lastMoveAt: NOW - 7_199_999 }), false, NOW, quiet, false)).toBe('moving');
    expect(boxState(view({ lastMoveAt: NOW - 7_200_000 }), false, NOW, quiet, false)).toBe('stalled');
  });

  it('never stalls with no threshold or no known move (G1 absent)', () => {
    expect(boxState(view({ lastMoveAt: NOW - 50 * HOUR }), false, NOW, null, false)).toBe('moving');
    expect(boxState(view({ lastMoveAt: null }), false, NOW, quiet, false)).toBe('moving');
  });
});

describe('movementWords', () => {
  it('says how long ago a moving programme moved', () => {
    const b = view({ lastMoveAt: NOW - 3 * MIN });
    expect(movementWords(b, 'moving', NOW)).toBe('moved 3m ago');
    expect(movementWords(view({ lastMoveAt: NOW - 20_000 }), 'moving', NOW)).toBe('moved just now');
  });

  it('says how long a stalled programme has been quiet, and what it waits on', () => {
    const at = NOW - (2 * HOUR + 10 * MIN);
    expect(movementWords(view({ lastMoveAt: at }), 'stalled', NOW)).toBe('no move 2h 10m');
    expect(movementWords(view({ lastMoveAt: at, waiting: 'awaiting-review' }), 'stalled', NOW)).toBe('no move 2h 10m · awaiting review');
    expect(movementWords(view({ lastMoveAt: at, waiting: 'merging' }), 'stalled', NOW)).toBe('no move 2h 10m · merging');
  });

  it('says paused under the operator\'s pause', () => {
    expect(movementWords(view({ lastMoveAt: NOW - 5 * HOUR }), 'paused', NOW)).toBe('paused');
  });

  it('says nothing when no move is known', () => {
    expect(movementWords(view({ lastMoveAt: null }), 'moving', NOW)).toBe('');
    expect(movementWords(view({ lastMoveAt: null }), 'needs', NOW)).toBe('');
  });
});

describe('boxOrder', () => {
  const ranked = (state: BoxState, at: number | null, id: string): { state: BoxState; view: ProgrammeBoxView } =>
    ({ state, view: view({ coordinatorId: id, lastMoveAt: at }) });

  it('orders needs, then stalled, then moving and paused, then the longest quiet first', () => {
    const list = [
      ranked('moving', NOW - 10 * MIN, 'm-recent'),
      ranked('paused', NOW - 3 * HOUR, 'p-old'),
      ranked('stalled', NOW - 3 * HOUR, 's'),
      ranked('moving', NOW - 50 * MIN, 'm-older'),
      ranked('needs', NOW - MIN, 'n'),
    ];
    expect([...list].sort(boxOrder).map((b) => b.view.coordinatorId)).toEqual(['n', 's', 'p-old', 'm-older', 'm-recent']);
  });

  it('is the order rankBoxes gives the card: a box that needs the operator first, whatever the tree\'s order', () => {
    const quiet = view({ coordinatorId: 'quiet' });
    const asks = view({ coordinatorId: 'asks', children: [{ kind: 'session', depth: 1, session: kid('w1', asking()) }] });
    expect(rankBoxes([quiet, asks], null, null, false).map((b) => [b.view.coordinatorId, b.state]))
      .toEqual([['asks', 'needs'], ['quiet', 'moving']]);
  });

  // Vacuous in the app until Task G1 (the rollup pins open a card that needs the operator, and nothing stalls before
  // G1's moves, threshold and clock); the branch is pinned here, and G1 adds the real case through FleetCards.
  it('keeps, on a folded card, the boxes that need the operator or have stalled, and counts the rest', () => {
    const ranked = [
      { state: 'needs' as const, view: view({ coordinatorId: 'a' }) },
      { state: 'moving' as const, view: view({ coordinatorId: 'b' }) },
    ];
    const lone = nestFleet([sess('l1', 'project-c'), sess('l2', 'project-c')], []);
    const f = foldedCard(ranked, [], lone);
    expect(f.keep.map((b) => b.view.coordinatorId)).toEqual(['a']);
    expect(f.more).toBe(3);
  });

  it('keeps the input order when no move is known', () => {
    const list = [ranked('moving', null, 'a'), ranked('moving', null, 'b'), ranked('moving', null, 'c')];
    expect([...list].sort(boxOrder).map((b) => b.view.coordinatorId)).toEqual(['a', 'b', 'c']);
  });
});

// Task G1b (D-7380; review 1152 F1): the instant a box crosses the stall watch's quiet time with no new frame, so the
// rollup's one timer (`useRollupClock`) wakes the list there. Per claimant, the box's own membership and its newest move.
describe('nextStallBoundary', () => {
  const QUIET = 2 * HOUR;
  const moved = (id: number, claimedBy: string, worker: string, at: number | null): RunSummary =>
    run(id, claimedBy, worker, { lastMoveAt: at });

  it('is the claimant\'s newest move plus the quiet time', () => {
    const runs = [moved(1, 'coord', 'w1', NOW - HOUR), moved(2, 'coord', 'w2', NOW - 30 * MIN)];
    expect(nextStallBoundary(runs, runLastMove, NOW, QUIET, false)).toBe(NOW - 30 * MIN + QUIET);
  });

  it('is null with no quiet time from the server, or no known move', () => {
    expect(nextStallBoundary([moved(1, 'coord', 'w1', NOW - HOUR)], runLastMove, NOW, null, false)).toBeNull();
    // An older server sends no `lastMoveAt`, which reads null (`runLastMove`); a coordinator's own run is no box.
    expect(nextStallBoundary([run(1, 'coord', 'w1'), moved(2, 'coord', 'coord', NOW - 30 * MIN)], runLastMove, NOW, QUIET, false))
      .toBeNull();
  });

  it('is null under the operator\'s pause: a paused programme never stalls', () => {
    expect(nextStallBoundary([moved(1, 'coord', 'w1', NOW - HOUR)], runLastMove, NOW, QUIET, true)).toBeNull();
  });

  it('is the earliest boundary still ahead across claimants, and none once every box has crossed', () => {
    const runs = [
      moved(1, 'coord-a', 'w1', NOW - 3 * HOUR),   // crossed an hour ago
      moved(2, 'coord-b', 'w2', NOW - 90 * MIN),   // crosses in 30 minutes
      moved(3, 'coord-c', 'w3', NOW - 10 * MIN),   // crosses in 110 minutes
    ];
    expect(nextStallBoundary(runs, runLastMove, NOW, QUIET, false)).toBe(NOW + 30 * MIN);
    expect(nextStallBoundary([runs[0]!], runLastMove, NOW, QUIET, false)).toBeNull();
    expect(nextStallBoundary([moved(4, 'coord', 'w4', NOW - QUIET)], runLastMove, NOW, QUIET, false)).toBeNull();
  });

  it('is the earliest boundary whatever the order the claimants come in (fix round 1, F6 i)', () => {
    const runs = [moved(1, 'coord-c', 'w3', NOW - 10 * MIN), moved(2, 'coord-b', 'w2', NOW - 90 * MIN)];
    expect(nextStallBoundary(runs, runLastMove, NOW, QUIET, false)).toBe(NOW + 30 * MIN);
  });

  it('is the instant the box over the same runs turns stalled, not a millisecond later', () => {
    const sessions = [coord, kid('w1'), kid('w2')];
    const runs = [moved(1, 'coord', 'w1', NOW - 90 * MIN), moved(2, 'coord', 'w2', NOW - 100 * MIN)];
    const at = nextStallBoundary(runs, runLastMove, NOW, QUIET, false)!;
    const box = only(boxesOf(sessions, runs, runLastMove));
    expect(rankBoxes([box], at - 1, QUIET, false)[0]!.state).toBe('moving');
    expect(rankBoxes([box], at, QUIET, false)[0]!.state).toBe('stalled');
  });
});

// Characterization (fix round 1, F1 precondition): what the boxes' wake answers today, over the shapes a programme-wide
// wake will sit beside. Green on the code before `nextProgrammeStallBoundary` joins the clock, and unchanged by it.
describe('nextStallBoundary, characterized before the programme wake joins it', () => {
  const QUIET = 2 * HOUR;
  const at = (id: number, claimedBy: string | null, worker: string, moved: number | null, over: Partial<RunSummary> = {}): RunSummary =>
    run(id, claimedBy as string, worker, { lastMoveAt: moved, claimedBy, ...over });
  const next = (runs: RunSummary[], quiet: number | null = QUIET, paused = false): number | null =>
    nextStallBoundary(runs, runLastMove, NOW, quiet, paused);

  it('two claimants: the earliest of their own boundaries still ahead', () => {
    expect(next([at(1, 'coord-a', 'w1', NOW - 30 * MIN), at(2, 'coord-b', 'w2', NOW - 90 * MIN)])).toBe(NOW + 30 * MIN);
  });

  it('a claimant with two programmes: one boundary, from the newest move over all its runs', () => {
    const runs = [
      at(1, 'coord-a', 'w1', NOW - 100 * MIN, { program: 'docs-sweep' }),
      at(2, 'coord-a', 'w2', NOW - 20 * MIN, { program: 'port-api' }),
    ];
    expect(next(runs)).toBe(NOW - 20 * MIN + QUIET);
  });

  it('runs with no claimant are skipped', () => {
    expect(next([at(1, null, 'w1', NOW - 30 * MIN)])).toBeNull();
    expect(next([at(1, null, 'w1', NOW - 30 * MIN), at(2, 'coord-a', 'w2', NOW - 90 * MIN)])).toBe(NOW + 30 * MIN);
  });

  it("a coordinator's run on itself is skipped: the box's boundary is its workers' newest move", () => {
    const runs = [at(1, 'coord-a', 'coord-a', NOW - 5 * MIN), at(2, 'coord-a', 'w2', NOW - 90 * MIN)];
    expect(next(runs)).toBe(NOW + 30 * MIN);
  });

  it('paused, no quiet time, or every boundary past: null', () => {
    const runs = [at(1, 'coord-a', 'w1', NOW - 30 * MIN)];
    expect(next(runs, QUIET, true)).toBeNull();
    expect(next(runs, null)).toBeNull();
    expect(next([at(1, 'coord-a', 'w1', NOW - 3 * HOUR), at(2, 'coord-b', 'w2', NOW - QUIET)])).toBeNull();
  });
});

// Fix round 1, F1: a programme with no box (a second programme, a claimant-less orphan) stalls at its OWN threshold, which
// the boxes' wakes do not name. Per open programme: the newest move over its runs, whoever claims them, plus the quiet time.
describe('nextProgrammeStallBoundary', () => {
  const QUIET = 2 * HOUR;
  const at = (id: number, program: string, claimedBy: string | null, moved: number | null): RunSummary =>
    run(id, claimedBy as string, `w${id}`, { program, lastMoveAt: moved, claimedBy });
  const next = (runs: RunSummary[], quiet: number | null = QUIET, paused = false): number | null =>
    nextProgrammeStallBoundary(runs, runLastMove, NOW, quiet, paused);

  it("a second programme older than its lead gives the second's own boundary", () => {
    const runs = [at(1, 'port-api', 'coord-a', NOW - 2 * MIN), at(2, 'docs-sweep', 'coord-a', NOW - 100 * MIN)];
    expect(next(runs)).toBe(NOW + 20 * MIN);
    // The box wake alone names the claimant's newest move, which is the lead's.
    expect(nextStallBoundary(runs, runLastMove, NOW, QUIET, false)).toBe(NOW - 2 * MIN + QUIET);
  });

  it('a programme whose runs have no claimant gives its own boundary', () => {
    const runs = [at(1, 'docs-sweep', null, NOW - 100 * MIN)];
    expect(next(runs)).toBe(NOW + 20 * MIN);
    expect(nextStallBoundary(runs, runLastMove, NOW, QUIET, false)).toBeNull();
  });

  it("a programme's boundary is the newest move over all its runs", () => {
    const runs = [at(1, 'docs-sweep', null, NOW - 100 * MIN), at(2, 'docs-sweep', 'coord-a', NOW - 30 * MIN)];
    expect(next(runs)).toBe(NOW - 30 * MIN + QUIET);
  });

  it('is the earliest boundary still ahead, and a programme already past its threshold is skipped', () => {
    const runs = [at(1, 'billing', null, NOW - 3 * HOUR), at(2, 'port-api', null, NOW - 90 * MIN), at(3, 'docs-sweep', null, NOW - 10 * MIN)];
    expect(next(runs)).toBe(NOW + 30 * MIN);
    expect(next([runs[0]!])).toBeNull();
    expect(next([at(4, 'billing', null, NOW - QUIET)])).toBeNull();
  });

  it('is null with no quiet time, with no known move, and under the operator\'s pause', () => {
    const runs = [at(1, 'docs-sweep', null, NOW - 100 * MIN)];
    expect(next(runs, null)).toBeNull();
    // An older server sends no `lastMoveAt` at all, which reads null (`runLastMove`).
    expect(next([run(2, 'coord-a', 'w2', { program: 'docs-sweep', claimedBy: null })])).toBeNull();
    expect(next(runs, QUIET, true)).toBeNull();
  });
});

describe('motionState', () => {
  const quiet = 2 * HOUR;
  it('is the pure state step: paused, then stalled, then moving, and never stalled without a threshold and a move', () => {
    expect(motionState(NOW - 5 * HOUR, NOW, quiet, true)).toBe('paused');
    expect(motionState(NOW - 7_199_999, NOW, quiet, false)).toBe('moving');
    expect(motionState(NOW - 7_200_000, NOW, quiet, false)).toBe('stalled');
    expect(motionState(NOW - 50 * HOUR, NOW, null, false)).toBe('moving');
    expect(motionState(null, NOW, quiet, false)).toBe('moving');
  });

  it("boxState's answers are unchanged: it asks needs first and calls motionState after", () => {
    const b = view({ lastMoveAt: NOW - 5 * HOUR });
    for (const paused of [true, false]) {
      expect(boxState(b, false, NOW, quiet, paused)).toBe(motionState(b.lastMoveAt, NOW, quiet, paused));
      expect(boxState(b, true, NOW, quiet, paused)).toBe('needs');
    }
  });
});

describe('reposOf', () => {
  const inRepo = (id: number, project: string): RunSummary => run(id, 'coord', `w${id}`, { project });

  it('names the distinct projects, the first one first and the rest in alphabetical order', () => {
    const runs = [inRepo(1, 'project-c'), inRepo(2, 'project-b'), inRepo(3, 'project-c')];
    expect(reposOf(runs, null)).toEqual(['project-b', 'project-c']);
    expect(reposOf(runs, 'project-c')).toEqual(['project-c', 'project-b']);
  });

  it('puts the first project nowhere when no run is in it', () => {
    expect(reposOf([inRepo(1, 'project-b')], 'project-a')).toEqual(['project-b']);
  });

  it('is empty for no runs', () => {
    expect(reposOf([], 'project-a')).toEqual([]);
  });
});

describe('programmeBoxes repos', () => {
  /** A card on `card`: the coordinator and its workers all render there, as the fleet tree nests them. */
  const onCard = (card: string, runs: RunSummary[], coordOver: Partial<FleetSession> = {}): ProgrammeBoxView => {
    const sessions = withRunBinding(
      [sess('coord', card, { role: 'coordinator', status: 'busy', bucket: 'working', ...coordOver }),
        ...runs.flatMap((r) => (r.sessionId === null ? [] : [sess(r.sessionId, card, { role: 'child' })]))],
      runs,
    );
    const cards = cardsOf(sessions);
    const here = runs.filter((r) => runCard(r, cards) === card);
    const far = runs.filter((r) => runCard(r, cards) !== card);
    return only(programmeBoxes(nestFleet(sessions, here), here, far, () => null, fleetHues(runs)));
  };
  const inRepo = (id: number, project: string): RunSummary => run(id, 'coord', `w${id}`, { project });

  it("lists the box's own project first, then the others", () => {
    const b = onCard('project-a', [inRepo(1, 'project-b'), inRepo(2, 'project-a')]);
    expect(b.repos).toEqual(['project-a', 'project-b']);
  });

  it('lists only the projects its runs work in when none is its own', () => {
    const b = onCard('project-a', [inRepo(1, 'project-c'), inRepo(2, 'project-c')]);
    expect(b.repos).toEqual(['project-c']);
  });

  it('counts a run whose worker renders on another card', () => {
    const sessions = withRunBinding(
      [sess('coord', 'project-a', { role: 'coordinator', status: 'busy', bucket: 'working' }),
        sess('w1', 'project-b', { role: 'child' })],
      [inRepo(1, 'project-b')],
    );
    const runs = [inRepo(1, 'project-b')];
    const cards = cardsOf(sessions);
    const here = runs.filter((r) => runCard(r, cards) === 'project-a');
    const far = runs.filter((r) => runCard(r, cards) !== 'project-a');
    expect(far).toHaveLength(1);
    const b = only(programmeBoxes(nestFleet(sessions.filter((s) => s.id === 'coord'), here), here, far, () => null, fleetHues(runs)));
    expect(b.abroad.map((r) => r.id)).toEqual([1]);
    expect(b.repos).toEqual(['project-b']);
  });

  it("puts the coordinator's card first when the board homes it elsewhere than its project", () => {
    const b = onCard('project-a', [inRepo(1, 'project-b'), inRepo(2, 'project-c')], { boardProject: 'project-c' });
    expect(b.repos).toEqual(['project-c', 'project-b']);
  });
});

describe('programmeProgress', () => {
  const row = (done: number, waveOf: number | null, over: Partial<ProgrammeRow> = {}): ProgrammeRow => ({
    slug: 'billing', title: 'Billing', currentWave: null, waveOf, claimedBy: 'coord',
    waves: { working: 0, waiting: 0, queued: 0, done, failed: 0 }, lastMoveAt: null, ending: null, ...over,
  });
  const frame = { wave: 3, waveOf: 6 };

  it('row: 3 of 8 waves done', () => {
    expect(programmeProgress(row(3, 8), frame)).toEqual({ text: '3 of 8 waves done', share: 0.375 });
  });

  it('row with a failure adds the failed count', () => {
    const r = row(3, 8, { waves: { working: 0, waiting: 0, queued: 0, done: 3, failed: 1 } });
    expect(programmeProgress(r, frame)).toEqual({ text: '3 of 8 waves done · 1 failed', share: 0.375 });
  });

  it('the clamp: more done than declared fills the bar and no more', () => {
    expect(programmeProgress(row(9, 8), frame)!.share).toBe(1);
  });

  it('row, no total: the count alone, no bar', () => {
    expect(programmeProgress(row(2, null), frame)).toEqual({ text: '2 waves done', share: null });
    expect(programmeProgress(row(1, null), frame)).toEqual({ text: '1 wave done', share: null });
  });

  it('no row: frame waves', () => {
    expect(programmeProgress(undefined, frame)).toEqual({ text: '3/6 waves', share: 0.5 });
  });

  it('ended row: frame waves', () => {
    const ended = row(8, 8, { ending: { outcome: 'complete', waves: 8, neverStarted: 0, closedBy: null } });
    expect(programmeProgress(ended, frame)).toEqual({ text: '3/6 waves', share: 0.5 });
  });

  it('empty row: frame waves', () => {
    expect(programmeProgress(row(0, null), frame)).toEqual({ text: '3/6 waves', share: 0.5 });
  });

  it('a landed row with nothing done of its declared waves: an empty bar, not the frame waves', () => {
    expect(programmeProgress(row(0, 8), frame)).toEqual({ text: '0 of 8 waves done', share: 0 });
  });

  it('no row, no wave: null', () => {
    expect(programmeProgress(undefined, { wave: 0, waveOf: null })).toBeNull();
  });
});

describe('reposWords', () => {
  it('joins the repositories less the excepted one', () => {
    expect(reposWords(['project-a', 'project-b'], 'project-a')).toBe('project-b');
    expect(reposWords(['project-a', 'project-b'], null)).toBe('project-a · project-b');
  });

  it('is null when none is left', () => {
    expect(reposWords(['project-a'], 'project-a')).toBeNull();
    expect(reposWords([], null)).toBeNull();
  });
});
