// Settings plan 2026-12-13, wave S2, Task 3: which way one settings change moves (`settingDirection`), one case per
// `decisionRowDirection` rule through the authority journal's own deciders, and the other direction kinds. Every gate fixture
// names the side it starts from. Neutral names only: this repository is public.
import { describe, it, expect } from 'vitest';
import { entryFor, type SettingEntry } from '../../shared/settingsCatalogue.js';
import type { DecisionRowId, DecisionRowSide } from '../../shared/decisionModel.js';
import type { AuthorityView } from '../src/coord/overlordAuthority.js';
import { settingDirection, type DecisionRowsView } from '../src/settings/direction.js';

const GATE: DecisionRowId = 'scope.widens';
const ADVICE: DecisionRowId = 'programme.pick';

const view = (over: Partial<AuthorityView> = {}): AuthorityView => ({
  designation: null, operatorRung: null, latches: new Map(), accountSet: null, modelClass: null, decisionRows: new Map(),
  consent: null, lastConfirm: null, ...over,
});
const side = (over: Partial<DecisionRowSide> = {}): DecisionRowSide => ({ mode: 'off', ceiling: 20, armedLine: null, held: false, ...over });
const rows = (m: Partial<Record<DecisionRowId, DecisionRowSide>>): DecisionRowsView => (r) => m[r] ?? null;
const none: DecisionRowsView = () => null;
const e = (path: string): SettingEntry => {
  const entry = entryFor(path);
  if (entry === null) throw new Error(`no entry for ${path}`);
  return entry;
};
const gatePath = `decisionModel.gates.${GATE}`;
const dir = (path: string, from: unknown, to: unknown, v: AuthorityView = view(), r: DecisionRowsView = none) =>
  settingDirection(e(path), path, from, to, v, r);

describe('settingDirection: a decision row, one case per rule (D-9653)', () => {
  it('a gate shadow to armed narrows (rule 6)', () => {
    expect(dir(gatePath, 'shadow', 'armed', view(), rows({ [GATE]: side({ mode: 'shadow' }) }))).toBe('narrows');
  });
  it('a gate off to armed widens (rule 2: a row that starts being asked)', () => {
    expect(dir(gatePath, 'off', 'armed', view(), rows({ [GATE]: side({ mode: 'off' }) }))).toBe('widens');
  });
  it('a ceiling raised widens (rule 1)', () => {
    const p = `decisionModel.ceilings.${ADVICE}`;
    expect(dir(p, 20, 40, view(), rows({ [ADVICE]: side({ mode: 'shadow', ceiling: 20 }) }))).toBe('widens');
    expect(dir(p, 20, 10, view(), rows({ [ADVICE]: side({ mode: 'shadow', ceiling: 20 }) }))).toBe('narrows');
  });
  it('off to shadow widens (rule 2)', () => {
    expect(dir(`decisionModel.gates.${ADVICE}`, 'off', 'shadow', view(), rows({ [ADVICE]: side({ mode: 'off' }) }))).toBe('widens');
  });
  it('a gate armed to shadow widens (rule 3: a gate that stops shutting)', () => {
    const armed = side({ mode: 'armed', armedLine: { id: 4, line: 0.9 } });
    expect(dir(gatePath, 'armed', 'shadow', view(), rows({ [GATE]: armed }))).toBe('widens');
  });
  it('a held gate let through widens (rule 4)', () => {
    // The fold names the row held and armed; the pasted `armed` is the arm door's resume, which clears `held`.
    const held = side({ mode: 'armed', armedLine: { id: 4, line: 0.9 }, held: true });
    expect(dir(gatePath, 'armed', 'armed', view({ decisionRows: new Map([[GATE, held]]) }))).toBe('widens');
  });
  it('an armed line moved to one not strictly stricter widens (rule 5); the same line kept narrows', () => {
    // The document names no line (G16), so the arm door keeps the side's own line: a gate armed with no line recorded moves
    // to no line, which is not strictly stricter. A gate armed on line 4 keeps line 4, the same line, and narrows.
    const noLine = side({ mode: 'armed', armedLine: null });
    const onLine = side({ mode: 'armed', armedLine: { id: 4, line: 0.9 } });
    expect(dir(gatePath, 'armed', 'armed', view({ decisionRows: new Map([[GATE, noLine]]) }))).toBe('widens');
    expect(dir(gatePath, 'armed', 'armed', view({ decisionRows: new Map([[GATE, onLine]]) }))).toBe('narrows');
  });
  it('the fold\'s side wins over the live read where the fold names the row', () => {
    // The live read says off (a move to armed would widen by rule 2); the fold says shadow, from which armed narrows.
    const fold = side({ mode: 'shadow' });
    expect(dir(gatePath, 'shadow', 'armed', view({ decisionRows: new Map([[GATE, fold]]) }), rows({ [GATE]: side() }))).toBe('narrows');
    // A ceiling lowered on a row the fold says is off, while the live read says shadow: from the fold's side the move only
    // lowers the ceiling and narrows; built over the read's side it would carry shadow in and widen (rule 2).
    const p = `decisionModel.ceilings.${ADVICE}`;
    const foldOff = view({ decisionRows: new Map([[ADVICE, side({ mode: 'off', ceiling: 20 })]]) });
    expect(dir(p, 20, 10, foldOff, rows({ [ADVICE]: side({ mode: 'shadow', ceiling: 20 }) }))).toBe('narrows');
  });
  it('a decision row neither the fold nor the decision model\'s read can measure answers unmeasured', () => {
    expect(dir(gatePath, 'shadow', 'armed')).toBe('unmeasured');
  });
  it('the fold\'s side stands when the live read has none', () => {
    const fold = side({ mode: 'shadow' });
    expect(dir(gatePath, 'shadow', 'armed', view({ decisionRows: new Map([[GATE, fold]]) }))).toBe('narrows');
  });
});

describe('settingDirection: the other kinds', () => {
  it('a rung advise to chat narrows, chat to full widens', () => {
    expect(dir('overlord.rung', 'advise', 'chat')).toBe('narrows');
    expect(dir('overlord.rung', 'chat', 'full')).toBe('widens');
  });
  it('a rung is read from the fold where it names the rung (authorityAgainstFold)', () => {
    // The document says advise, but the journal's fold says off: advise is then a widening from the fold's side.
    expect(dir('overlord.rung', 'full', 'advise', view({ operatorRung: 'off' }))).toBe('widens');
  });
  it('a rung word outside the ladder answers unmeasured', () => {
    expect(dir('overlord.rung', 'advise', 'sideways')).toBe('unmeasured');
  });
  it('retire narrows, designate widens', () => {
    expect(dir('overlord.running', true, false)).toBe('narrows');
    expect(dir('overlord.running', false, true)).toBe('widens');
  });
  it('the model class: to fable widens, to opus narrows', () => {
    expect(dir('overlord.modelClass', 'opus', 'fable')).toBe('widens');
    expect(dir('overlord.modelClass', 'fable', 'opus')).toBe('narrows');
    expect(dir('overlord.modelClass', null, 'fable')).toBe('widens');
  });
  it('the account pools: a subset narrows, a new pool widens, "auto" widens from a tagged set', () => {
    expect(dir('overlord.accountPools', ['pool-a', 'pool-b'], ['pool-a'])).toBe('narrows');
    expect(dir('overlord.accountPools', ['pool-a'], ['pool-a', 'pool-b'])).toBe('widens');
    expect(dir('overlord.accountPools', ['pool-a'], 'auto')).toBe('widens');
    expect(dir('overlord.accountPools', ['pool-a'], 'auto', view({ accountSet: { pools: ['pool-a'], untagged: true } }))).toBe('narrows');
  });
  it('an order entry: later words, larger numbers and false to true widen', () => {
    expect(dir('fleet.update.channel', 'stable', 'dev')).toBe('widens');
    expect(dir('fleet.update.channel', 'dev', 'stable')).toBe('narrows');
    expect(dir('fleet.update.channel', null, 'dev')).toBe('widens');
    expect(dir('fleet.workersCap', 4, 8)).toBe('widens');
    expect(dir('fleet.workersCap', 8, 4)).toBe('narrows');
    expect(dir('fleet.workersCap', 'auto', 4)).toBe('widens');
  });
  it('a fixed entry answers its class', () => {
    expect(dir('fleet.update.pinnedTag', null, 'v1.2.3')).toBe('widens');
  });
});
