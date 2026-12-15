// D-9769: the item raise's refusals of an ask the operator does not need (`coord/itemRaisePolicy.ts`, L1). The operator ruled
// "refuse" on 2026-12-15. Every rule has a case here that goes red when the rule is deleted: measured by deleting each rule's
// `if` block in turn (the plan, docs/superpowers/plans/2026-12-15-item-raise-refusals.md, records the measurement).
import { describe, expect, it } from 'vitest';
import {
  GOALS_QUOTE_MIN, NOTHING_NEEDED_PHRASES, WITHDRAWN_DUPLICATE_WINDOW_MS, citesGoals, decideItemRaise, itemTitleKey,
  nothingNeededPhrase, readDoneWhenLine, type PinnedGoals, type RaiseFacts, type RaiseNeighbour,
} from '../src/coord/itemRaisePolicy.js';
import { REFUSAL_STATUS, ITEM_RAISE_REFUSALS } from '../../shared/refusal.js';

const NOW = 1_800_000_000_000;
const DO: RaiseFacts = {
  kind: 'do', title: 'Turn on the setting', why: 'The wave needs it.', soonLabel: null,
  recommended: null, recommendedWhy: null, cls: null, doneWhenLine: null,
};
const DECIDE: RaiseFacts = { ...DO, kind: 'decide', title: 'Pick the order', recommended: 0, recommendedWhy: 'It is cheaper.' };
const GOALS: PinnedGoals = {
  inShort: 'Ship the history reader to every fleet box this quarter.',
  doneWhen: ['Every box answers history search within two seconds.', 'The reader survives a server restart.'],
};
const NONE: PinnedGoals = { inShort: null, doneWhen: null };
const decide = (raise: RaiseFacts, goals: PinnedGoals = GOALS, neighbours: readonly RaiseNeighbour[] = []) =>
  decideItemRaise(raise, goals, neighbours, NOW);

describe('the vocabulary', () => {
  it('declares the four words once, each with its status', () => {
    expect(Object.values(ITEM_RAISE_REFUSALS)).toEqual(['decide-needs-recommendation', 'o3-needs-done-when', 'nothing-needed-yet', 'duplicate-item']);
    expect(Object.values(ITEM_RAISE_REFUSALS).map((w) => REFUSAL_STATUS[w])).toEqual([400, 400, 400, 409]);
  });
});

describe('rule 1: a decide item names its recommended option', () => {
  it('passes a decide item with both halves, and any other kind with neither', () => {
    expect(decide(DECIDE)).toEqual({ ok: true });
    expect(decide(DO)).toEqual({ ok: true });
  });
  it.each([
    ['no option named', { recommended: null }],
    ['no reasons', { recommendedWhy: null }],
    ['neither', { recommended: null, recommendedWhy: null }],
  ])('refuses a decide item with %s, and its remedy points at the call record', (_n, over) => {
    const v = decide({ ...DECIDE, ...over });
    expect(v).toMatchObject({ ok: false, why: 'decide-needs-recommendation' });
    expect(!v.ok && v.remedy).toMatch(/ccrc-api calls record/);
  });
  it('holds for O1, O2 and O4 too', () => {
    for (const cls of ['O1', 'O2', 'O4'] as const) {
      expect(decide({ ...DECIDE, cls, recommended: null })).toMatchObject({ ok: false, why: 'decide-needs-recommendation' });
    }
  });
});

describe('rule 2: an O3 item cites the line of the pinned goals it changes', () => {
  const O3: RaiseFacts = { ...DO, title: 'Widen the scope', cls: 'O3' };
  it('refuses an O3 item with no citation, and its remedy names a big call', () => {
    const v = decide(O3);
    expect(v).toMatchObject({ ok: false, why: 'o3-needs-done-when' });
    expect(!v.ok && v.detail).toMatch(/1 to 2/);
    expect(!v.ok && v.remedy).toMatch(/big call recorded with ccrc-api calls record/);
  });
  it.each([
    ['line 1', { line: 1 }],
    ['the last line', { line: 2 }],
    ['a quote of a done-when line, in another case and spacing', { quote: 'SURVIVES  a server   restart' }],
    ['a quote of the In short copy', { quote: 'history reader to every fleet box' }],
  ])('passes an O3 item that cites %s', (_n, cite) => {
    expect(decide({ ...O3, doneWhenLine: cite })).toEqual({ ok: true });
  });
  it.each([
    ['line 0', { line: 0 }],
    ['a line past the last', { line: 3 }],
    ['a quote the goals do not carry', { quote: 'a goal nobody pinned anywhere' }],
    ['a quote shorter than the minimum', { quote: 'server restart' }],
  ])('refuses an O3 item that cites %s', (_n, cite) => {
    expect(decide({ ...O3, doneWhenLine: cite })).toMatchObject({ ok: false, why: 'o3-needs-done-when' });
  });
  it('passes an O3 item on a programme with nothing pinned: it is the item that sets the goals', () => {
    expect(decide(O3, NONE)).toEqual({ ok: true });
    expect(decide(O3, { inShort: '  ', doneWhen: [] })).toEqual({ ok: true });
  });
  it('passes the In short copy alone as goals to cite, with no definition of done', () => {
    const g = { inShort: GOALS.inShort, doneWhen: null };
    expect(decide(O3, g)).toMatchObject({ ok: false, why: 'o3-needs-done-when' });
    expect(decide({ ...O3, doneWhenLine: { quote: 'every fleet box this quarter' } }, g)).toEqual({ ok: true });
  });
  it('never touches another class', () => {
    for (const cls of ['O1', 'O2', 'O4', 'O5', 'O6', 'none'] as const) expect(decide({ ...DO, cls })).toEqual({ ok: true });
  });
  it('the quote minimum is the bound', () => {
    const exact = 'survives a server restart'.slice(-GOALS_QUOTE_MIN);
    expect(exact).toHaveLength(GOALS_QUOTE_MIN);
    expect(citesGoals({ quote: exact }, GOALS)).toBe(true);
    expect(citesGoals({ quote: exact.slice(1) }, GOALS)).toBe(false);
  });
});

describe('rule 3: an item that says nothing is needed yet is not raised', () => {
  it.each([
    ['the title', { title: 'FYI: the wave landed' }],
    ['why', { why: 'The wave landed. No action needed yet.' }],
    ['why, with another spacing and case', { why: 'No   ACTION required.' }],
    ['the soon label', { soonLabel: 'nothing to do yet' }],
  ])('refuses an item whose %s says so, naming the phrase', (_n, over) => {
    const v = decide({ ...DO, ...over });
    expect(v).toMatchObject({ ok: false, why: 'nothing-needed-yet' });
    expect(!v.ok && v.detail).toMatch(/"(fyi|no action needed|no action required|nothing to do yet)"/);
  });
  it('matches whole words only', () => {
    expect(nothingNeededPhrase(['The fyipass job', 'no actions needed by anyone else'])).toBeNull();
    expect(nothingNeededPhrase(['fyi'])).toBe('fyi');
  });
  it('every phrase in the list is matched', () => {
    for (const p of NOTHING_NEEDED_PHRASES) expect(nothingNeededPhrase([`Before. ${p}. After.`]), p).not.toBeNull();
  });
  it('never refuses O1, O2 or O4, which must always reach the operator', () => {
    for (const cls of ['O1', 'O2', 'O4'] as const) expect(decide({ ...DO, cls, why: 'No action needed yet.' })).toEqual({ ok: true });
    expect(decide({ ...DO, cls: 'O5', why: 'No action needed yet.' })).toMatchObject({ ok: false, why: 'nothing-needed-yet' });
  });
});

describe('rule 4: one item per question', () => {
  const open = (id: number, title: string, state: RaiseNeighbour['state'] = 'open', closedAt: number | null = null): RaiseNeighbour =>
    ({ id, title, state, closedAt });
  it('refuses a title an open or checking item has, naming it, with the withdraw door in the remedy', () => {
    for (const state of ['open', 'checking'] as const) {
      const v = decide(DO, GOALS, [open(7, 'Turn on the setting', state)]);
      expect(v).toMatchObject({ ok: false, why: 'duplicate-item', id: 7 });
      expect(!v.ok && v.remedy).toMatch(/ccrc-api items withdraw 7/);
    }
  });
  it('compares normalised titles: case, punctuation, spacing and a commit id are not a new question', () => {
    expect(decide({ ...DO, title: 'Land PR at 3f9a2c1d' }, GOALS, [open(9, 'land pr at  0b1e2f3a!')])).toMatchObject({ why: 'duplicate-item', id: 9 });
    expect(itemTitleKey('Turn on: the SETTING.')).toBe(itemTitleKey('turn on the setting'));
    expect(itemTitleKey('Wave 3 plan')).not.toBe(itemTitleKey('Wave 4 plan'));
  });
  it('refuses a title withdrawn inside the last 24 hours, and passes it after', () => {
    const recent = open(4, 'Turn on the setting', 'withdrawn', NOW - WITHDRAWN_DUPLICATE_WINDOW_MS + 1);
    expect(decide(DO, GOALS, [recent])).toMatchObject({ ok: false, why: 'duplicate-item', id: 4 });
    expect(decide(DO, GOALS, [{ ...recent, closedAt: NOW - WITHDRAWN_DUPLICATE_WINDOW_MS }])).toEqual({ ok: true });
  });
  it('passes a different title, and a closed item of the same title', () => {
    expect(decide(DO, GOALS, [open(1, 'Turn off the setting'), open(2, 'Turn on the setting', 'done', NOW - 1)])).toEqual({ ok: true });
  });
  it('holds for O1, O2 and O4 too', () => {
    expect(decide({ ...DO, cls: 'O1' }, GOALS, [open(3, 'Turn on the setting')])).toMatchObject({ ok: false, why: 'duplicate-item' });
  });
});

describe('the doneWhenLine field', () => {
  it('reads absent, a line number or a quote on O3, and refuses it on another class or in another shape', () => {
    expect(readDoneWhenLine(undefined, 'O1')).toEqual({ ok: true, cite: null });
    expect(readDoneWhenLine(null, null)).toEqual({ ok: true, cite: null });
    expect(readDoneWhenLine(2, 'O3')).toEqual({ ok: true, cite: { line: 2 } });
    expect(readDoneWhenLine('  a quote  ', 'O3')).toEqual({ ok: true, cite: { quote: 'a quote' } });
    for (const bad of [0, -1, 1.5, '', '   ', ['x'], { line: 1 }]) expect(readDoneWhenLine(bad, 'O3').ok, String(bad)).toBe(false);
    expect(readDoneWhenLine(1, 'O1')).toMatchObject({ ok: false, detail: expect.stringMatching(/O3 only/) });
    expect(readDoneWhenLine(1, null).ok).toBe(false);
  });
});
