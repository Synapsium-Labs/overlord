// Flows wave 2 (plan 2026-11-19-flows-w2 Task 2): the operator's default flow, and the flow a programme pins once, at its
// row's first write. On main that write is the programme lifecycle's one row creator (`mintInTx`), so every way a programme
// starts pins the same way, and a programme rebuilt from its ledger pins nothing. Fixture homes only.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { NO_PLAN_CHANGES, applyPlanChanges, declareMapStructure } from '../src/coord/planStore.js';
import { mintInTx } from '../src/coord/programmeLifecycleStore.js';
import { skeletonFlowDoc } from '../../shared/flows.js';
import { flowBriefShadow } from '../src/flows/briefShadow.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const store = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-flows-pin-'), 'coord.db')));
/** Opens a run of `program`; one coordinator owns at most one live programme (R11 rule 4), so each has its own. */
const open = (coord: CoordStore, program: string, wave = 1): void => {
  const r = coord.openRun({ program, title: `wave ${wave}`, project: 'project-a', wave, waveOf: 2, claimedBy: `lane-a-${program}` });
  expect(r).toHaveProperty('id');
};
/** A flow with `n` published versions. */
const published = (coord: CoordStore, n: number): number => {
  const doc = skeletonFlowDoc('Mine');
  const id = coord.createFlow(doc, null, 1);
  for (let i = 0; i < n; i++) expect(coord.publishFlow(id, doc, 2 + i)).toMatchObject({ ok: true });
  return id;
};

describe('the flow a programme pins', () => {
  it('pins nothing while there is no default', () => {
    const coord = store();
    published(coord, 1);
    open(coord, 'programme-a');
    expect(coord.readProgrammeFlowPin('programme-a')).toBeNull();
  });

  it('pins the default\'s newest version at the first write, and a newer publish or a changed default does not move the pin', () => {
    const coord = store();
    const id = published(coord, 2);
    expect(coord.setDefaultFlow(id)).toEqual({ ok: true });
    open(coord, 'programme-a');
    expect(coord.readProgrammeFlowPin('programme-a')).toEqual({ flowId: id, version: 2 });
    const doc = skeletonFlowDoc('Mine');
    expect(coord.publishFlow(id, doc, 9)).toEqual({ ok: true, version: 3 });
    const other = published(coord, 1);
    coord.setDefaultFlow(other);
    open(coord, 'programme-a', 2);
    expect(coord.readProgrammeFlowPin('programme-a')).toEqual({ flowId: id, version: 2 });
    open(coord, 'programme-b');
    expect(coord.readProgrammeFlowPin('programme-b')).toEqual({ flowId: other, version: 1 });
    expect(coord.flowPinnedBy(id)).toBe(1);
  });

  it('the plan put, when it writes the row first, pins the same way', () => {
    const coord = store();
    const id = published(coord, 1);
    coord.setDefaultFlow(id);
    applyPlanChanges(coord.db, 'programme-c', NO_PLAN_CHANGES(), 'lane-a-project-a', 5, { home: 'project-a', title: 'Programme C' });
    expect(coord.readProgrammeFlowPin('programme-c')).toEqual({ flowId: id, version: 1 });
  });

  // Kit wave 17 Task 1: what stays when the pin becomes a history. The first pin is the row's own first INSERT.
  it('a plan put with no run pins at the row\'s first INSERT, and the first run sees that pin', () => {
    const coord = store();
    const id = published(coord, 1);
    coord.setDefaultFlow(id);
    applyPlanChanges(coord.db, 'programme-i', NO_PLAN_CHANGES(), 'lane-a-project-a', 5, { home: 'project-a', title: 'Programme I' });
    expect(coord.db.prepare('SELECT COUNT(*) AS n FROM runs WHERE program = ?').get('programme-i')).toEqual({ n: 0 });
    expect(coord.db.prepare('SELECT flowId, flowVersion FROM programs WHERE slug = ?').get('programme-i'))
      .toEqual({ flowId: id, flowVersion: 1 });
    // The plan put bound `lane-a-project-a` as the programme's coordinator, so that lane opens its first run.
    expect(coord.openRun({ program: 'programme-i', title: 'wave 1', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'lane-a-project-a' }))
      .toHaveProperty('id');
    expect(coord.readProgrammeFlowPin('programme-i')).toEqual({ flowId: id, version: 1 });
  });

  it('publishing versions 2 and 3 of the pinned flow leaves the pin, and the brief shadow it names, at version 1', () => {
    const coord = store();
    const id = published(coord, 1);
    coord.setDefaultFlow(id);
    open(coord, 'programme-j');
    const doc = skeletonFlowDoc('Mine');
    expect(coord.publishFlow(id, doc, 10)).toEqual({ ok: true, version: 2 });
    expect(coord.publishFlow(id, doc, 11)).toEqual({ ok: true, version: 3 });
    const pin = coord.readProgrammeFlowPin('programme-j');
    expect(pin).toEqual({ flowId: id, version: 1 });
    const read = coord.readFlowVersion(id, 1);
    expect(flowBriefShadow({ pin, doc: read.ok ? (read.value?.doc ?? null) : null, kind: 'review', vars: {}, prefix: 'P\n\n', todayBytes: 3 }))
      .toBe(`flow-brief:no-block ${id}@1`);
  });

  it('opening the next wave after the default changed to another flow keeps the first pin', () => {
    const coord = store();
    const id = published(coord, 1);
    coord.setDefaultFlow(id);
    open(coord, 'programme-k');
    const other = published(coord, 1);
    expect(coord.setDefaultFlow(other)).toEqual({ ok: true });
    open(coord, 'programme-k', 2);
    expect(coord.db.prepare('SELECT flowId, flowVersion FROM programs WHERE slug = ?').get('programme-k'))
      .toEqual({ flowId: id, flowVersion: 1 });
    expect(coord.readProgrammeFlowPin('programme-k')).toEqual({ flowId: id, version: 1 });
  });

  it('the Linear backlog\'s paused row, minted through the plan map\'s path, pins the same way (review 4492 F3)', () => {
    const coord = store();
    const id = published(coord, 1);
    coord.setDefaultFlow(id);
    declareMapStructure(coord.db, 1, 'programme-d', NO_PLAN_CHANGES(), 'linear-sync', 6,
      { home: 'project-a', title: 'Programme D', state: 'paused' });
    expect(coord.db.prepare('SELECT state FROM programs WHERE slug = ?').get('programme-d')).toEqual({ state: 'paused' });
    expect(coord.readProgrammeFlowPin('programme-d')).toEqual({ flowId: id, version: 1 });
  });

  it('the one row creator pins nothing when told `none`', () => {
    const coord = store();
    const id = published(coord, 1);
    coord.setDefaultFlow(id);
    mintInTx(coord.db, { slug: 'programme-g', title: 'Programme G', state: 'paused', actor: { kind: 'system', id: 'test' },
      why: 'backlog', flowPin: 'none' }, 6);
    expect(coord.readProgrammeFlowPin('programme-g')).toBeNull();
  });

  // Review Focus (plan): a default naming a flow with no version (the door refuses one, so it is planted here) never pins
  // version NULL: both columns stay NULL, never a flow id beside a NULL version.
  it('a mint while the default names a flow with no version pins nothing, never version NULL (review 4492 F8)', () => {
    const coord = store();
    const draftOnly = coord.createFlow(skeletonFlowDoc('Draft'), null, 1);
    coord.db.prepare('UPDATE flow_settings SET defaultFlowId = ? WHERE id = 1').run(draftOnly);
    expect(coord.readDefaultFlow()).toBe(draftOnly);
    open(coord, 'programme-h');
    expect(coord.db.prepare('SELECT flowId, flowVersion FROM programs WHERE slug = ?').get('programme-h'))
      .toEqual({ flowId: null, flowVersion: null });
    expect(coord.readProgrammeFlowPin('programme-h')).toBeNull();
    expect(coord.flowPinnedBy(draftOnly)).toBe(0);
  });

  it('the operator\'s start door pins the same way', () => {
    const coord = store();
    const id = published(coord, 1);
    coord.setDefaultFlow(id);
    expect(coord.startProgramme({ slug: 'programme-e', title: 'Programme E', actor: { kind: 'operator', id: 'device-a' },
      why: 'started', coordinator: null }, 7)).toEqual({ ok: true });
    expect(coord.readProgrammeFlowPin('programme-e')).toEqual({ flowId: id, version: 1 });
  });

  it('a programme rebuilt from its ledger pins nothing (reconstruct is not a start)', () => {
    const coord = store();
    const id = published(coord, 1);
    coord.setDefaultFlow(id);
    coord.reconstruct({
      ledger: { slug: 'programme-f', title: 'Recovered', waves: [{ wave: 1, of: 1, handoffCommit: null }] },
      registry: { sessionId: 'lane-a-recovered', project: 'project-a', workspace: 'recovered', branch: 'ws/recovered', held: null },
      prHistory: [],
    });
    expect(coord.db.prepare('SELECT slug FROM programs WHERE slug = ?').get('programme-f')).toEqual({ slug: 'programme-f' });
    expect(coord.readProgrammeFlowPin('programme-f')).toBeNull();
  });
});

describe('the default flow', () => {
  it('refuses a flow with no published version and an unknown one; null clears', () => {
    const coord = store();
    const draftOnly = coord.createFlow(skeletonFlowDoc('Draft'), null, 1);
    expect(coord.setDefaultFlow(draftOnly)).toEqual({ ok: false, refused: 'unpublished' });
    expect(coord.setDefaultFlow(99)).toEqual({ ok: false, refused: 'not-found' });
    const id = published(coord, 1);
    coord.setDefaultFlow(id);
    expect(coord.readDefaultFlow()).toBe(id);
    expect(coord.setDefaultFlow(null)).toEqual({ ok: true });
    expect(coord.readDefaultFlow()).toBeNull();
  });

  it('a pinned flow cannot be deleted; deleting the unpinned default clears it', () => {
    const coord = store();
    const pinned = published(coord, 1);
    coord.setDefaultFlow(pinned);
    open(coord, 'programme-a');
    expect(coord.deleteFlow(pinned)).toEqual({ refused: 'pinned', by: 1 });
    expect(coord.readFlow(pinned)).toMatchObject({ ok: true, value: { id: pinned, latestVersion: 1 } });
    const spare = published(coord, 1);
    coord.setDefaultFlow(spare);
    expect(coord.deleteFlow(spare)).toEqual({ changed: true });
    expect(coord.readDefaultFlow()).toBeNull();
    open(coord, 'programme-b');
    expect(coord.readProgrammeFlowPin('programme-b')).toBeNull();
  });
});
