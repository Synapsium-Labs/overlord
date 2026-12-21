// Programme console C5: an `operator-act` checkpoint's open item rides the work map's checkpoint (`workMapOf`,
// `server/src/coord/workMap.ts`), so the console can badge the checkpoint itself, ticket or not. On `statusOf`'s terms: only an
// `operator-act` checkpoint's item, and absent for none (an older server's shape), never a null a toEqual case would see.
import { describe, it, expect } from 'vitest';
import type { CheckpointView, EpicView, TicketView } from '../../shared/plan.js';
import { workMapOf, type WorkMapInput } from '../src/coord/workMap.js';

const tk = (key: string, over: Partial<TicketView> = {}): TicketView => ({
  key, kind: 'work', title: `T ${key}`, project: 'project-a', checkpoint: null, source: 'plan', state: 'open', runId: null,
  identifier: null, url: null, sync: 'none', syncWord: null, ...over,
});
const cp = (key: string, kind: CheckpointView['kind']): CheckpointView => ({
  key, title: `C ${key}`, kind, state: 'open', proves: [], metAt: null, evidence: null, url: null, sync: 'none', syncWord: null,
});
const ep = (tickets: TicketView[], checkpoints: CheckpointView[]): EpicView => ({
  key: 'e1', title: 'Epic e1', summary: 's', project: 'project-a', waves: [1], state: 'active', url: null, sync: 'none',
  syncWord: null, checkpoints, tickets,
});
const input = (epic: EpicView, items: [string, number][]): WorkMapInput => ({
  plan: { program: 'prog-a', planned: true, initiatives: [], epics: [epic], doneWhen: [], declared: true, end: null, done: new Map() },
  runs: [], verdicts: new Map(), openItems: [], checkpointItems: new Map(items), evidence: new Map(), closed: new Map(), prLinks: new Map(),
});

describe('a checkpoint carries the open item that blocks it', () => {
  it('an operator-act checkpoint with no ticket carries its item', () => {
    const v = workMapOf(input(ep([tk('t1')], [cp('c1', 'operator-act')]), [['e1/c1', 42]]));
    expect(v.epics[0]!.checkpoints[0]!.itemId).toBe(42);
  });
  it('a checkpoint of another kind does not, as its tickets do not wait on it', () => {
    const v = workMapOf(input(ep([tk('t1', { checkpoint: 'c1' })], [cp('c1', 'acceptance')]), [['e1/c1', 42]]));
    expect(v.epics[0]!.checkpoints[0]).not.toHaveProperty('itemId');
    expect(v.items[0]!.itemIds).toEqual([]);
  });
  it('a checkpoint with no open item has no field at all', () => {
    const v = workMapOf(input(ep([tk('t1')], [cp('c1', 'operator-act')]), []));
    expect(v.epics[0]!.checkpoints[0]).not.toHaveProperty('itemId');
  });
});
