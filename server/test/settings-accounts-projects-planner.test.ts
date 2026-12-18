// Settings plan 2026-12-13, wave S4 (`settings-2c`): the planner's two rules for the accounts and projects sections.
//   (1) Task 2: an account or a project the live document does not hold plans "Do it there" ("add it in Accounts", "Add
//       project"), never a write and never a removal, in a paste and in a changes body.
//   (2) Must close (review 6005's F2, carried): a mark on any ANCESTOR of a change's path (`accounts`, `projects`, `boxes`,
//       one account or one project) plans `refused`, why `unmeasured`, for both body shapes; never `moved` or `applies`.
// The real writers' cases are in `settings-accounts-projects-writers.test.ts`. Neutral names only: this repository is public.
import { describe, it, expect } from 'vitest';
import { UNREADABLE, entryFor } from '../../shared/settingsCatalogue.js';
import {
  changesOf, resolveChange, type Change, type SettingsChanges, type SettingsDocument, type SettingsPaste,
} from '../../shared/settingsDoc.js';
import type { AuthorityView } from '../src/coord/overlordAuthority.js';
import { composeDocument } from '../src/settings/compose.js';
import { applySteps, planSettings, type PlanInput } from '../src/settings/planner.js';
import { example1 } from './settingsFixture.js';

const VIEW: AuthorityView = {
  designation: null, operatorRung: null, latches: new Map(), accountSet: null, modelClass: null, decisionRows: new Map(),
  consent: null, lastConfirm: null,
};
/** Every path S4 writes, as a registered writer would make it: the rules must hold with the writers present. */
const S4_WRITTEN = ['accounts.<id>.enabled', 'accounts.<id>.pool', 'accounts.<id>.costliestClassIncluded', 'projects.<name>.pool',
  'projects.<name>.treatAsPublic'];
const liveDoc = (): SettingsDocument => composeDocument(example1());
function withAt(doc: SettingsDocument, keys: string[], v: unknown): SettingsDocument {
  const out = structuredClone(doc) as Record<string, unknown>;
  let node = out;
  for (const k of keys.slice(0, -1)) node = node[k] as Record<string, unknown>;
  node[keys.at(-1)!] = v;
  return out as SettingsDocument;
}
const resolved = (cs: readonly Change[]) => cs.map((c) => resolveChange(c, entryFor(c.path)!));
function input(body: SettingsPaste | SettingsChanges, live: SettingsDocument): PlanInput {
  const changes = 'changes' in body ? resolved((body as SettingsChanges).changes) : resolved(changesOf(live, body as SettingsPaste));
  return {
    live, body, changes, written: new Set(S4_WRITTEN), checks: new Map(), stepUps: new Map(), held: () => undefined,
    authority: VIEW, decisionRows: () => null,
  };
}
const paste = (live: SettingsDocument, sections: Record<string, unknown>): SettingsPaste =>
  ({ version: 1, revision: live.revision, ...sections }) as SettingsPaste;
const changes = (...cs: Change[]): SettingsChanges => ({ version: 1, changes: cs });
const lines = (i: PlanInput) => planSettings(i).lines.map((l) => ({ path: l.path, verdict: l.verdict, why: l.why }));

describe('S4: an account or a project the live document does not hold plans "Do it there"', () => {
  it('a paste naming an account the roster lacks plans do-it-there, "add it in Accounts", and carries no value', () => {
    const live = liveDoc();
    const plan = planSettings(input(paste(live, { accounts: { 'lane-z': { pool: 'pool-b', enabled: false } } }), live));
    expect(plan.lines.map((l) => `${l.path} ${l.verdict}`).sort())
      .toEqual(['accounts.lane-z.enabled do-it-there', 'accounts.lane-z.pool do-it-there']);
    for (const l of plan.lines) {
      expect(l.why).toMatch(/add it in Accounts/);
      expect(l).not.toHaveProperty('to');
      expect(l).not.toHaveProperty('from');
    }
    // Apply reports it skipped, with its place, and writes nothing.
    expect(applySteps(plan).every((s) => s.kind === 'report' && s.outcome === 'skipped')).toBe(true);
  });
  it('a paste naming a project the walk has not listed plans do-it-there, "Add project"', () => {
    const live = liveDoc();
    const got = lines(input(paste(live, { projects: { 'project-z': { treatAsPublic: true } } }), live));
    expect(got).toEqual([{ path: 'projects.project-z.treatAsPublic', verdict: 'do-it-there', why: expect.stringMatching(/Add project/) }]);
  });
  it('a changes body naming a missing account or project plans do-it-there, never moved', () => {
    const live = liveDoc();
    const got = lines(input(changes(
      { path: 'accounts.lane-z.costliestClassIncluded', from: false, to: true },
      { path: 'projects.project-z.pool', from: null, to: 'pool-a' },
    ), live));
    expect(got.map((l) => [l.path, l.verdict])).toEqual([
      ['accounts.lane-z.costliestClassIncluded', 'do-it-there'], ['projects.project-z.pool', 'do-it-there'],
    ]);
  });
  it('CONTROL: an account and a project the live document holds still plan through their writers', () => {
    const live = liveDoc();
    const got = lines(input(paste(live, { accounts: { 'lane-a': { pool: 'pool-b' } }, projects: { 'project-a': { pool: 'pool-a' } } }), live));
    expect(got.map((l) => [l.path, l.verdict])).toEqual([['accounts.lane-a.pool', 'applies'], ['projects.project-a.pool', 'applies']]);
  });
});

describe('S4 must close (review 6005 F2): a mark on any ancestor of a change\'s path plans refused, why unmeasured', () => {
  const cases: [string, string[], Change][] = [
    ['the accounts section', ['accounts'], { path: 'accounts.lane-a.pool', from: null, to: 'pool-b' }],
    ['one account', ['accounts', 'lane-a'], { path: 'accounts.lane-a.enabled', from: true, to: false }],
    ['the projects section', ['projects'], { path: 'projects.project-a.treatAsPublic', from: false, to: true }],
    ['one project', ['projects', 'project-a'], { path: 'projects.project-a.pool', from: null, to: 'pool-a' }],
    ['the boxes section', ['boxes'], { path: 'boxes.node-2.sessionSliceMemoryMax', from: '12G', to: '16G' }],
  ];
  for (const [name, keys, change] of cases) {
    it(`${name} unreadable: a paste plans refused unmeasured`, () => {
      const live = withAt(liveDoc(), keys, UNREADABLE);
      const sections = { [change.path.split('.')[0]!]: {} } as Record<string, Record<string, unknown>>;
      let node: Record<string, unknown> = sections[change.path.split('.')[0]!]!;
      const parts = change.path.split('.');
      for (const k of parts.slice(1, -1)) node = (node[k] = {}) as Record<string, unknown>;
      node[parts.at(-1)!] = change.to;
      const got = lines(input(paste(live, sections), live));
      expect(got).toEqual([{ path: change.path, verdict: 'refused', why: expect.stringMatching(/^unmeasured/) }]);
    });
    it(`${name} unreadable: a changes body plans refused unmeasured, never moved or applies`, () => {
      const live = withAt(liveDoc(), keys, UNREADABLE);
      const got = lines(input(changes(change), live));
      expect(got).toEqual([{ path: change.path, verdict: 'refused', why: expect.stringMatching(/^unmeasured/) }]);
    });
  }
  it('CONTROL: an unreadable sibling (another account) does not refuse this account\'s line', () => {
    const live = withAt(withAt(liveDoc(), ['accounts', 'lane-b'], UNREADABLE), ['accounts', 'lane-a', 'pool'], 'pool-a');
    const got = lines(input(changes({ path: 'accounts.lane-a.pool', from: 'pool-a', to: 'pool-b' }), live));
    expect(got.map((l) => l.verdict)).toEqual(['applies']);
  });
});
