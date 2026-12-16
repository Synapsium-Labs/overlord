// The box-and-members step both skins read (left-panel-programme-first, plan Task 1). `fleetBoxes` is lifted unchanged
// out of the Status view's `statusView`: its pins, status-groups.test.ts and status-programmes.test.tsx, stay green
// through the move commit, and these cases pin the lifted function's own contract: a box's members in card order (its
// children on its own card, then its far workers), a gone box with none, what is drawn, which coordinators are boxes at
// all, and the order the boxes come in.
//
// RED FIRST on the unchanged tree: `fleetBoxes` is not exported from `src/fleet/programmePanel.ts`, which does not exist.
import { describe, expect, it } from 'vitest';
import type { FleetSession, RunSummary } from '../../shared/api';
import { fleetTree } from '../src/fleet/fleetTree';
import { fleetBoxes, type BoxClock } from '../src/fleet/programmePanel';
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
