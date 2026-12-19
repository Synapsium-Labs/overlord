// Settings plan 2026-12-13, wave S6: the planner's line for a box key whose live value the document could not read. The writer's
// owner check reaches the line before the generic `unmeasured` one: a refusal in the writer's own words, or a `place` (an owner
// that cannot write the key from the console). An unread section above the key still wins. Neutral names only.
import { describe, it, expect } from 'vitest';
import { UNREADABLE, entryFor } from '../../shared/settingsCatalogue.js';
import { resolveChange, type SettingsChanges, type SettingsDocument } from '../../shared/settingsDoc.js';
import type { AuthorityView } from '../src/coord/overlordAuthority.js';
import { composeDocument } from '../src/settings/compose.js';
import { planSettings, type OwnerCheck, type PlanInput } from '../src/settings/planner.js';
import { example1 } from './settingsFixture.js';

const VIEW: AuthorityView = {
  designation: null, operatorRung: null, latches: new Map(), accountSet: null, modelClass: null, decisionRows: new Map(),
  consent: null, lastConfirm: null,
};
const KEPT = 'boxes.node-1.sessionSliceMemoryMax';
const RETIRING = 'retiring.node-1.CCRC_BACKUP_KEEP';
const UNMEASURED = 'unmeasured: the live value could not be read';
const REFUSAL: OwnerCheck = {
  refusal: { word: 'unreadable', detail: 'set it with the plain form, `ccrc settings set <KEY> <VALUE>`, on the box\'s own terminal' }, warning: 'w',
};
const PLACE: OwnerCheck = { refusal: null, warning: null, place: 'the box\'s own terminal' };
const NEITHER: OwnerCheck = { refusal: null, warning: null };

/** The example document with `boxes.node-1` an object, `path`'s leaf set to `leaf`, and optionally `boxes.node-1` itself the mark. */
function doc(path: string, leaf: unknown, sectionMark = false): SettingsDocument {
  const out = structuredClone(composeDocument(example1())) as Record<string, any>;
  const [top, node, key] = path.split('.') as [string, string, string];
  out[top] ??= {};
  out[top][node] = sectionMark ? UNREADABLE : { ...(out[top][node] ?? {}), [key]: leaf };
  return out as SettingsDocument;
}
function planOne(path: string, to: string, live: SettingsDocument, check?: OwnerCheck) {
  const body: SettingsChanges = { version: 1, changes: [{ path, from: '2G', to: { value: to } }] };
  const entry = entryFor(path)!;
  const input: PlanInput = {
    live, body, changes: body.changes.map((c) => resolveChange(c, entry)), written: new Set([entry.path]),
    checks: new Map(check === undefined ? [] : [[path, check]]), stepUps: new Map(), held: () => undefined,
    authority: VIEW, decisionRows: () => null,
  };
  const p = planSettings(input);
  expect(p.lines).toHaveLength(1);
  return p.lines[0]!;
}

describe.each([[KEPT, '8G'], [RETIRING, '9']])('planSettings: a box key the live document cannot read (%s)', (path, to) => {
  it('is a catalogue entry', () => { expect(entryFor(path)).not.toBeNull(); });

  it('the writer\'s refusal is the line, in its words, with no from or to', () => {
    const l = planOne(path, to, doc(path, UNREADABLE), REFUSAL);
    expect(l.verdict).toBe('refused');
    expect(l.why).toBe(`unreadable: ${REFUSAL.refusal!.detail}`);
    expect(l.warning).toBe('w');
    expect(l).not.toHaveProperty('from');
    expect(l).not.toHaveProperty('to');
  });

  it('a place makes it do-it-there at that place', () => {
    const l = planOne(path, to, doc(path, UNREADABLE), PLACE);
    expect(l.verdict).toBe('do-it-there');
    expect(l.place).toBe(PLACE.place);
    expect(l.why).toContain(PLACE.place!);
    expect(l).not.toHaveProperty('to');
  });

  it('a place wins over a refusal', () => {
    const l = planOne(path, to, doc(path, UNREADABLE), { ...REFUSAL, place: 'the box\'s own terminal' });
    expect(l.verdict).toBe('do-it-there');
    expect(l.place).toBe('the box\'s own terminal');
  });

  it('no check, or a check with neither, is the generic unmeasured line (characterization)', () => {
    for (const check of [undefined, NEITHER]) {
      const l = planOne(path, to, doc(path, UNREADABLE), check);
      expect(l.verdict).toBe('refused');
      expect(l.why).toBe(UNMEASURED);
    }
  });

  it('a readable live value with a place is do-it-there at that place', () => {
    const l = planOne(path, to, doc(path, '2G'), PLACE);
    expect(l.verdict).toBe('do-it-there');
    expect(l.place).toBe(PLACE.place);
  });

  it('an unread section above the key is still unmeasured, whatever the check says', () => {
    for (const check of [REFUSAL, PLACE]) {
      const l = planOne(path, to, doc(path, '2G', true), check);
      expect(l.verdict).toBe('refused');
      expect(l.why).toBe('unmeasured: a section above this key could not be read');
    }
  });
});
