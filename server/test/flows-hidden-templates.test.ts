// Kit wave 18, task 1 (plan 2026-12-15-kit-flows-w5b, Decision 7, D-9801): the hidden templates list in coord.db. One
// table keyed by template id, one writer (`flowsStore.ts#setTemplateHidden`); hiding a template hides every version of it
// and changes no flow. A real `CoordStore` on a fixture coord.db; neutral names only.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { skeletonFlowDoc } from '../../shared/flows.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const mk = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-flows-hidden-'), 'coord.db')));
const ids = (r: ReturnType<CoordStore['readHiddenTemplates']>): string[] => {
  expect(r).toMatchObject({ ok: true });
  return r.ok ? r.value : [];
};

describe('the hidden templates list', () => {
  it('hides a template once, keeps its first time, and lists ids sorted', () => {
    const s = mk();
    expect(ids(s.readHiddenTemplates())).toEqual([]);
    expect(ids(s.setTemplateHidden('b', true, 10))).toEqual(['b']);
    expect(ids(s.setTemplateHidden('a', true, 20))).toEqual(['a', 'b']);
    expect(ids(s.setTemplateHidden('a', true, 30))).toEqual(['a', 'b']);
    expect(ids(s.readHiddenTemplates())).toEqual(['a', 'b']);
    expect(s.db.prepare('SELECT template, at FROM flow_hidden_templates ORDER BY template').all()).toEqual([
      { template: 'a', at: 20 }, { template: 'b', at: 10 }]);
  });

  it('shows a template again, and showing one never hidden changes nothing', () => {
    const s = mk();
    s.setTemplateHidden('a', true, 1);
    s.setTemplateHidden('b', true, 2);
    expect(ids(s.setTemplateHidden('a', false, 3))).toEqual(['b']);
    expect(ids(s.setTemplateHidden('c', false, 4))).toEqual(['b']);
    expect(ids(s.setTemplateHidden('a', false, 5))).toEqual(['b']);
    expect(s.db.prepare('SELECT template, at FROM flow_hidden_templates').all()).toEqual([{ template: 'b', at: 2 }]);
  });

  it('a write that fails answers { ok: false } with a detail, and never throws (fix round 1, F15)', () => {
    const s = mk();
    s.db.exec('DROP TABLE flow_hidden_templates');
    for (const hidden of [true, false]) {
      const r = s.setTemplateHidden('a', hidden, 1);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.detail).toEqual(expect.any(String));
      if (!r.ok) expect(r.detail).not.toBe('');
    }
  });

  it('a hidden template changes no flow: a copy keeps its source and still publishes', () => {
    const s = mk();
    const doc = skeletonFlowDoc('Mine');
    const id = s.createFlow(doc, { template: 'ccrc', version: 1 }, 1);
    ids(s.setTemplateHidden('ccrc', true, 2));
    const flow = s.readFlow(id);
    expect(flow).toMatchObject({ ok: true });
    if (flow.ok) expect(flow.value?.source).toEqual({ template: 'ccrc', version: 1 });
    expect(s.publishFlow(id, doc, 3)).toMatchObject({ ok: true, version: 1 });
  });
});
