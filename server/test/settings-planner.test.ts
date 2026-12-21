// Settings plan 2026-12-13, wave S2, Task 3: the planner (`planSettings`, `applyOrder`) over Example 1's composed document,
// with S1's carried must-closes F13, F16 and F17 (review 5961). Neutral names only: this repository is public.
import { describe, it, expect } from 'vitest';
import { SECRET_MASK } from '../../shared/api.js';
import { UNREADABLE, entryFor } from '../../shared/settingsCatalogue.js';
import { SWITCHES } from '../../shared/switches.js';
import {
  changesOf, checkDocumentText, resolveChange, type Change, type SettingsChanges, type SettingsDocument, type SettingsPaste,
} from '../../shared/settingsDoc.js';
import type { DecisionRowId, DecisionRowSide } from '../../shared/decisionModel.js';
import type { AuthorityView } from '../src/coord/overlordAuthority.js';
import { composeDocument } from '../src/settings/compose.js';
import { applyOrder, planSettings, type OwnerCheck, type PlanInput } from '../src/settings/planner.js';
import { example1 } from './settingsFixture.js';

const VIEW: AuthorityView = {
  designation: null, operatorRung: null, latches: new Map(), accountSet: null, modelClass: null, decisionRows: new Map(),
  consent: null, lastConfirm: null,
};
const liveDoc = (): SettingsDocument => composeDocument(example1());
/** A copy of the live document with one leaf set, by its keys. */
function withLeaf(doc: SettingsDocument, keys: string[], v: unknown): SettingsDocument {
  const out = structuredClone(doc) as Record<string, unknown>;
  let node = out;
  for (const k of keys.slice(0, -1)) node = node[k] as Record<string, unknown>;
  node[keys.at(-1)!] = v;
  return out as SettingsDocument;
}
const resolved = (cs: readonly Change[]) => cs.map((c) => resolveChange(c, entryFor(c.path)!));

interface Opts {
  live?: SettingsDocument; written?: string[]; checks?: Record<string, OwnerCheck>; stepUps?: Record<string, boolean>;
  held?: (r: string) => SettingsDocument | undefined; authority?: AuthorityView;
  rows?: Partial<Record<DecisionRowId, DecisionRowSide>>; maskedLive?: SettingsDocument;
}
function input(body: SettingsPaste | SettingsChanges, o: Opts = {}): PlanInput {
  const live = o.live ?? liveDoc();
  const changes = 'changes' in body
    ? resolved((body as SettingsChanges).changes.filter((c) => entryFor(c.path) !== null))
    : resolved(changesOf(live, body as SettingsPaste));
  return {
    live, body, changes, written: new Set(o.written ?? []), checks: new Map(Object.entries(o.checks ?? {})),
    stepUps: new Map(Object.entries(o.stepUps ?? {})), held: o.held ?? (() => undefined), authority: o.authority ?? VIEW,
    decisionRows: (r) => o.rows?.[r] ?? null, ...(o.maskedLive === undefined ? {} : { maskedLive: o.maskedLive }),
  };
}
const changes = (...cs: Change[]): SettingsChanges => ({ version: 1, changes: cs });
const onlyLine = (i: PlanInput) => {
  const p = planSettings(i);
  expect(p.lines).toHaveLength(1);
  return p.lines[0]!;
};

describe('planSettings: the paste guard', () => {
  it('a revision mismatch gives stale with moved from held, or moved null when nothing is held (D-9659)', () => {
    const live = liveDoc();
    const older = withLeaf(live, ['overlord', 'rung'], 'chat');
    const paste: SettingsPaste = { version: 1, revision: 'c41f9a07', overlord: { rung: 'advise' } };
    expect(planSettings(input(paste, { live, held: (r) => (r === 'c41f9a07' ? older : undefined) })).stale)
      .toEqual({ moved: ['overlord.rung'] });
    expect(planSettings(input(paste, { live })).stale).toEqual({ moved: null });
  });
  it('a paste at the live revision is not stale, and a key at its live value plans nothing', () => {
    const live = liveDoc();
    const p = planSettings(input({ version: 1, revision: live.revision, overlord: { rung: 'advise' } }, { live }));
    expect(p.stale).toBeNull();
    expect(p.lines).toEqual([]);
    expect(p.revision).toBe(live.revision);
  });
});

describe('planSettings: a changes body', () => {
  it('a line whose from is not the live value plans moved, naming the key, and the other lines plan as usual', () => {
    const p = planSettings(input(changes(
      { path: 'overlord.rung', from: 'full', to: 'chat' },
      { path: 'fleet.approvalsOnSingleBox', from: true, to: false },
    )));
    expect(p.lines.map((l) => [l.path, l.verdict])).toEqual([['overlord.rung', 'moved'], ['fleet.approvalsOnSingleBox', 'do-it-there']]);
    expect(p.lines[0]!.why).toMatch(/^moved/);
    expect(p.stale).toBeNull();
  });
  it('a line whose to is the live value, or the default the live null stands for, plans nothing', () => {
    expect(planSettings(input(changes(
      { path: 'overlord.rung', from: 'advise', to: 'advise' },
      { path: 'fleet.update.channel', from: null, to: 'stable' },
    ))).lines).toEqual([]);
    // One body sets a key once (D-9691), so the null spelling is its own body.
    expect(planSettings(input(changes({ path: 'fleet.update.channel', from: null, to: null }))).lines).toEqual([]);
  });
  it('a line naming a read-only key is skipped (S1 F13)', () => {
    const p = planSettings(input(changes({ path: 'stops.coordinationPaused', from: false, to: true })));
    expect(p.lines).toEqual([]);
  });
});

describe('planSettings: lines', () => {
  const box = 'boxes.node-2.sessionSliceMemoryMax';
  it('a null or "auto" at an auto box key resolves to clear and plans one line, with no box read', () => {
    const live = withLeaf(liveDoc(), ['boxes', 'node-2', 'sessionSliceMemoryMax'], '16G');
    for (const to of [null, 'auto']) {
      const i = input(changes({ path: box, from: '16G', to }), { live });
      expect(i.changes[0]!.to).toEqual({ clear: true });
      const l = onlyLine(i);
      expect(l.verdict).toBe('do-it-there');
      // A line Apply does not write carries no value (review 5989's F2).
      expect(Object.hasOwn(l, 'to') || Object.hasOwn(l, 'from')).toBe(false);
    }
  });
  it('a value the owner check refuses gives refused with the owner\'s words', () => {
    const l = onlyLine(input(changes({ path: 'retiring.automation.rollIdle', from: null, to: 'off' }), {
      written: ['retiring.automation.rollIdle'],
      checks: { 'retiring.automation.rollIdle': { refusal: { word: 'bad-targets', detail: 'not a roll target' }, warning: null } },
    }));
    expect(l.verdict).toBe('refused');
    expect(l.why).toBe('bad-targets: not a roll target');
  });
  it('an owner check with a warning and no refusal gives applies with the warning on the line', () => {
    const l = onlyLine(input(changes({ path: 'retiring.automation.rollIdle', from: null, to: 'off' }), {
      written: ['retiring.automation.rollIdle'],
      checks: { 'retiring.automation.rollIdle': { refusal: null, warning: 'idle sessions stop rolling' } },
    }));
    expect(l.verdict).toBe('applies');
    expect(l.warning).toBe('idle sessions stop rolling');
  });
  it('a writable path with no writer gives do-it-there with its place', () => {
    const l = onlyLine(input(changes({ path: 'retiring.automation.rollIdle', from: null, to: 'off' })));
    expect(l.verdict).toBe('do-it-there');
    expect(l.place).toBe(entryFor('retiring.automation.rollIdle')!.place);
  });
  it('a never entry gives do-it-there with its place, even with a writer named', () => {
    const l = onlyLine(input(changes({ path: 'fleet.approvalsOnSingleBox', from: true, to: false }), { written: ['fleet.approvalsOnSingleBox'] }));
    expect(l.verdict).toBe('do-it-there');
    expect(l.place).toBe(entryFor('fleet.approvalsOnSingleBox')!.place);
  });
  it('a narrowing gives applies', () => {
    const l = onlyLine(input(changes({ path: 'overlord.rung', from: 'advise', to: 'chat' }), { written: ['overlord.rung'] }));
    expect([l.verdict, l.cls, l.stepUp]).toEqual(['applies', 'narrowing', false]);
  });
  it('fleet.update.channel stable to dev with no writer gives do-it-there, stepUp and class widening (class first)', () => {
    const l = onlyLine(input(changes({ path: 'fleet.update.channel', from: null, to: 'dev' })));
    expect([l.verdict, l.cls, l.stepUp]).toEqual(['do-it-there', 'widening', true]);
  });
  it('a yours-alone narrowing gives applies, and a yours-alone widening gives confirm', () => {
    const written = ['fleet.update.channel'];
    const widen = onlyLine(input(changes({ path: 'fleet.update.channel', from: null, to: 'dev' }), { written }));
    expect([widen.verdict, widen.yoursAlone, widen.stepUp]).toEqual(['confirm', true, true]);
    const live = withLeaf(liveDoc(), ['fleet', 'update', 'channel'], 'dev');
    const narrow = onlyLine(input(changes({ path: 'fleet.update.channel', from: 'dev', to: 'stable' }), { written, live }));
    expect([narrow.verdict, narrow.yoursAlone, narrow.stepUp]).toEqual(['applies', true, false]);
  });
  it('a writer whose stepUp says true makes the line ask the step-up even when the direction narrows', () => {
    const p = planSettings(input(changes({ path: 'overlord.rung', from: 'advise', to: 'chat' }), {
      written: ['overlord.rung'], stepUps: { 'overlord.rung': true },
    }));
    expect([p.lines[0]!.verdict, p.lines[0]!.cls, p.lines[0]!.stepUp, p.stepUp]).toEqual(['applies', 'narrowing', true, true]);
  });
  it('a workers cap raised shows class spend, its entry\'s widening', () => {
    const live = withLeaf(liveDoc(), ['fleet', 'workersCap'], 4);
    const l = onlyLine(input(changes({ path: 'fleet.workersCap', from: 4, to: 8 }), { live, written: ['fleet.workersCap'] }));
    expect([l.verdict, l.cls, l.stepUp]).toEqual(['confirm', 'spend', true]);
  });
  it('a direction nothing can measure is refused unmeasured', () => {
    const l = onlyLine(input(changes({ path: 'decisionModel.gates.scope.widens', from: null, to: 'armed' }), {
      written: ['decisionModel.gates.<row>'],
    }));
    expect(l.verdict).toBe('refused');
    expect(l.why).toMatch(/^unmeasured/);
  });
  it('a path the catalogue does not name is refused unknown-key', () => {
    const live = liveDoc();
    const p = planSettings({ ...input(changes(), { live }), changes: [{ path: 'fleet.nothing', from: null, to: { value: 1 } }] });
    expect(p.lines.map((l) => [l.verdict, l.why])).toEqual([['refused', 'unknown-key: the catalogue has no such key']]);
  });
  it('a do-it-there line never sets the plan\'s step-up', () => {
    expect(planSettings(input(changes({ path: 'fleet.update.channel', from: null, to: 'dev' }))).stepUp).toBe(false);
  });
});

describe('planSettings: what the plan echoes (S1 F16, F17)', () => {
  it('an elsewhere pointer plans do-it-there and never echoes what was pasted under it (F16)', () => {
    const live = liveDoc();
    const paste: SettingsPaste = { version: 1, revision: live.revision, integrations: { testBox: { token: 'pasted-text-here' } } };
    const p = planSettings(input(paste, { live }));
    expect(p.lines).toHaveLength(1);
    expect(p.lines[0]!.verdict).toBe('do-it-there');
    expect(JSON.stringify(p)).not.toContain('pasted-text-here');
    expect(Object.hasOwn(p.lines[0]!, 'to') || Object.hasOwn(p.lines[0]!, 'from')).toBe(false);
    expect(p.lines[0]!.place).toBe(entryFor('integrations.testBox')!.place);
  });
  it('a masked value equal to the masked live value is no change; any other masked value is bad-value (F17)', () => {
    const path = 'boxes.node-1.publicName';
    const live = liveDoc();
    const maskedLive = withLeaf(live, ['boxes', 'node-1', 'publicName'], SECRET_MASK);
    const same = changes({ path, from: 'console.example.org', to: SECRET_MASK });
    expect(planSettings(input(same, { live, maskedLive, written: [path] })).lines).toEqual([]);
    const refused = onlyLine(input(same, { live, written: [path] }));
    expect([refused.verdict, refused.why?.split(':')[0]]).toEqual(['refused', 'bad-value']);
    const other = onlyLine(input(changes({ path, from: 'console.example.org', to: `x${SECRET_MASK}` }), { live, maskedLive, written: [path] }));
    expect(other.verdict).toBe('refused');
  });
});

describe('planSettings: a typed from never comes back (review 5989 F2)', () => {
  // The reviewer's case: a passphrase the shape masker does not count, typed into three changes lines' `from`.
  const PASS = 'correct horse battery staple ridge';
  const ROLL = 'retiring.automation.rollIdle';
  it('the check refuses a secret\'s from that is not the status shape secret-value, and names no part of it', () => {
    const live = liveDoc();
    const checked = checkDocumentText(JSON.stringify({ version: 1, changes: [
      { path: 'secrets.consolePassphrase', from: PASS, to: { set: true } },
      { path: 'integrations.testBox', from: PASS, to: { note: 'x' } },
      { path: 'secrets.dnsSecret', from: PASS, to: { set: false } },
    ] }), live);
    expect(checked.ok).toBe(false);
    expect(!checked.ok && checked.problems.map((p) => [p.path, p.word]))
      .toEqual([['secrets.consolePassphrase', 'secret-value'], ['secrets.dnsSecret', 'secret-value']]);
    expect(JSON.stringify(checked)).not.toContain('horse');
  });
  it('a do-it-there and a moved line the check passes carry no from and no to, so the plan holds no part of it', () => {
    const live = liveDoc();
    const checked = checkDocumentText(JSON.stringify({ version: 1, changes: [
      { path: 'integrations.testBox', from: PASS, to: { note: 'x' } },
      { path: ROLL, from: PASS, to: 'off' },
    ] }), live);
    if (!checked.ok || !('changes' in checked)) throw new Error('the check refused the body');
    const p = planSettings(input(checked.changes, { live, written: [ROLL] }));
    expect(p.lines.map((l) => [l.path, l.verdict])).toEqual([['integrations.testBox', 'do-it-there'], [ROLL, 'moved']]);
    expect(JSON.stringify(p)).not.toContain('horse');
    for (const l of p.lines) expect(Object.hasOwn(l, 'from') || Object.hasOwn(l, 'to')).toBe(false);
  });
  it('a line Apply writes still carries its from and to', () => {
    const l = onlyLine(input(changes({ path: ROLL, from: null, to: 'off' }), { written: [ROLL] }));
    expect([l.verdict, l.from, l.to]).toEqual(['applies', null, { value: 'off' }]);
  });
});

describe('planSettings: an unreadable live value is unmeasured (review 5989 F4)', () => {
  const ROLL = 'retiring.automation.rollIdle';
  const live = (): SettingsDocument => withLeaf(liveDoc(), ['retiring', 'automation', 'rollIdle'], UNREADABLE);
  it('a changes body\'s line plans refused unmeasured, never moved', () => {
    const l = onlyLine(input(changes({ path: ROLL, from: null, to: 'off' }), { live: live(), written: [ROLL] }));
    expect([l.verdict, l.why]).toEqual(['refused', 'unmeasured: the live value could not be read']);
  });
  it('a paste\'s line plans refused unmeasured, never applies', () => {
    const doc = live();
    const paste: SettingsPaste = { version: 1, revision: doc.revision, retiring: { automation: { rollIdle: 'off' } } };
    const l = onlyLine(input(paste, { live: doc, written: [ROLL] }));
    expect([l.verdict, l.why]).toEqual(['refused', 'unmeasured: the live value could not be read']);
  });
});

describe('planSettings: one key, one line (D-9691; the S2 review\'s finding 1, and its nit 2)', () => {
  const ROLL = 'retiring.automation.rollIdle';
  it('a changes body that sets one key twice plans every line for it refused, and the other lines as usual', () => {
    const p = planSettings(input(changes(
      { path: ROLL, from: null, to: 'off' },
      { path: 'overlord.rung', from: 'advise', to: 'off' },
      { path: ROLL, from: null, to: 'coordinators' },
    ), { written: [ROLL, 'overlord.rung'] }));
    expect(p.lines.map((l) => [l.path, l.verdict])).toEqual([[ROLL, 'refused'], ['overlord.rung', 'applies'], [ROLL, 'refused']]);
    expect(p.lines[0]!.why).toMatch(/^repeated-key: /);
  });
  it('a paste that spells one key twice, nested and dotted, is refused at that key', () => {
    const live = liveDoc();
    // A spelling equal to the live value is no change (`changesOf`), so the one that differs is the line, unambiguously.
    const paste = { version: 1, revision: live.revision, fleet: { update: { channel: 'dev' }, 'update.channel': 'beta' } } as unknown as SettingsPaste;
    const p = planSettings(input(paste, { live, written: ['fleet.update.channel'] }));
    expect(p.lines.filter((l) => l.path === 'fleet.update.channel').map((l) => l.verdict)).toEqual(['refused', 'refused']);
  });
  it('a changes line\'s from reads null as the catalogue default, on both sides', () => {
    // The switch row's default, whichever word it holds: S3's first task moves it to the default in force (call 5572).
    const DEF: string = SWITCHES['roll-idle-targets'].default;
    const OTHER = DEF === 'all' ? 'coordinators' : 'all';
    const live = liveDoc();
    const atDefault = withLeaf(live, ['retiring', 'automation', 'rollIdle'], null);
    const spelt = withLeaf(live, ['retiring', 'automation', 'rollIdle'], DEF);
    expect(onlyLine(input(changes({ path: ROLL, from: DEF, to: 'off' }), { live: atDefault, written: [ROLL] })).verdict).toBe('applies');
    expect(onlyLine(input(changes({ path: ROLL, from: null, to: 'off' }), { live: spelt, written: [ROLL] })).verdict).toBe('applies');
    expect(onlyLine(input(changes({ path: ROLL, from: OTHER, to: 'off' }), { live: spelt, written: [ROLL] })).verdict).toBe('moved');
  });
});

describe('applyOrder', () => {
  it('puts narrowing lines first, then modelClass and accountPools before running when all three widen', () => {
    let live = withLeaf(liveDoc(), ['overlord', 'running'], false);
    live = withLeaf(live, ['overlord', 'modelClass'], 'opus');
    const written = ['overlord.running', 'overlord.accountPools', 'overlord.modelClass', 'overlord.rung'];
    const p = planSettings(input(changes(
      { path: 'overlord.running', from: false, to: true },
      { path: 'overlord.accountPools', from: ['pool-a'], to: ['pool-a', 'pool-b'] },
      { path: 'overlord.modelClass', from: 'opus', to: 'fable' },
      { path: 'overlord.rung', from: 'advise', to: 'chat' },
    ), { live, written }));
    expect(p.lines.map((l) => l.verdict)).toEqual(['confirm', 'confirm', 'confirm', 'applies']);
    expect(applyOrder(p).map((l) => l.path)).toEqual(['overlord.rung', 'overlord.modelClass', 'overlord.accountPools', 'overlord.running']);
  });
});
