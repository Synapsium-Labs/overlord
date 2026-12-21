// Settings plan 2026-12-13, wave S4, Task 3 (D-9665, review 5959's F7): the readers of this wave's keys in `gatherReadings`,
// each the owner's own reader, with every distinction kept: a stored value composes as that value (the catalogue's default as
// `null`), and an owner that cannot answer composes `{"unreadable":true}` and is listed under `measured.unreadable`, never a
// default and never an empty section.
//   - `accounts.<id>.enabled`: the account's kill-switch marker in the registry listing (`limits.ts#disabledLanesOf`).
//   - `accounts.<id>.costliestClassIncluded`: the roster's `fableBilling` (`included` is true, `credits` false, unset null).
//   - `projects.<name>.pool` and `.treatAsPublic`: the console's project listing, each project's pool tag as the registry
//     reads it, and the linking row's override.
// Plus the plan's "A caller of the check" (D-9690): a project or account named like a token passes the check against the live
// document these readers compose, and is refused without it. Neutral names only: this repository is public.
import { describe, expect, it } from 'vitest';
import path from 'node:path';
import type { ProjectPoolWire } from '../../shared/api.js';
import { entryFor } from '../../shared/settingsCatalogue.js';
import { checkDocumentText, liveValueAt, resolveChange, type Change } from '../../shared/settingsDoc.js';
import type { AuthorityView } from '../src/coord/overlordAuthority.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { composeDocument } from '../src/settings/compose.js';
import { planSettings } from '../src/settings/planner.js';
import { projectsListingVerdict, type ProjectsListingRead } from '../src/settings/projectsListing.js';
import { gatherReadings, type ProjectsSource } from '../src/settings/readings.js';
import { mkTmp } from './tmpHelpers.js';

const UNREADABLE = { unreadable: true };
const store = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-settings-s4-readers-'), '.ccrc', 'coord.db')));

interface Account { id: string; pool: string | null; fableBilling: 'included' | 'credits' | null }
const account = (id: string, o: Partial<Account> = {}): Account => ({ id, pool: null, fableBilling: null, ...o });
const rosterOf = (accounts: readonly Account[]) =>
  ({ accounts, byId: new Map(accounts.map((a) => [a.id, a])) }) as never;
const listedProjects = (rows: readonly [string, ProjectPoolWire][]): ProjectsSource =>
  ({ list: async () => ({ ok: true, projects: rows.map(([name, pool]) => ({ name, pool })) }) });

interface Opts { accounts?: readonly Account[]; listing?: readonly string[] | null; projects?: ProjectsSource; coord?: CoordStore | null }
const docOf = async (o: Opts = {}) => {
  const coord = o.coord === null ? undefined : (o.coord ?? store());
  const listing = o.listing === undefined ? [] : o.listing;
  const doc = composeDocument(await gatherReadings({
    cfg: { roster: rosterOf(o.accounts ?? []), authEnabled: true, registryDir: '/nonexistent/registry', ccrcDir: '/nonexistent/ccrc' },
    io: {
      readdirMeasured: async () => (listing === null ? { ok: false, reason: 'unreadable' } : { ok: true, entries: [...listing] }) as never,
      statMeasured: async () => ({ ok: false, reason: 'absent' }) as never,
    },
    coord, decisions: undefined, box: { nodes: () => ({ ok: true, nodes: [] }), key: () => ({ unmeasured: 'none' }) }, capNow: undefined,
    ...(o.projects === undefined ? {} : { projects: o.projects }),
  }));
  const unreadable = (doc as unknown as { measured: { unreadable: string[] } }).measured.unreadable;
  return { doc, at: (p: string): unknown => liveValueAt(doc, p), unreadable };
};

describe('an account\'s on or off reader: the kill-switch marker in the registry listing', () => {
  it('no marker is on (the default, null); a marker is off; another account\'s marker is not this one\'s', async () => {
    const accounts = [account('lane-a'), account('lane-b')];
    const d = await docOf({ accounts, listing: ['lane-b-disabled', 'lane-a.json'] });
    expect(d.at('accounts.lane-a.enabled')).toBeNull();
    expect(d.at('accounts.lane-b.enabled')).toBe(false);
    expect(d.unreadable).not.toContain('accounts.lane-a.enabled');
  });
  it('a registry that could not be listed is unreadable for every account, never on', async () => {
    const d = await docOf({ accounts: [account('lane-a')], listing: null });
    expect(d.at('accounts.lane-a.enabled')).toEqual(UNREADABLE);
    expect(d.unreadable).toContain('accounts.lane-a.enabled');
  });
});

describe('an account\'s costliest-class reader: the roster\'s fableBilling', () => {
  it('included is true, credits is false (the default, null), unset is the default', async () => {
    const d = await docOf({ accounts: [account('lane-a', { fableBilling: 'included' }), account('lane-b', { fableBilling: 'credits' }), account('lane-c')] });
    expect(d.at('accounts.lane-a.costliestClassIncluded')).toBe(true);
    expect(d.at('accounts.lane-b.costliestClassIncluded')).toBeNull();
    expect(d.at('accounts.lane-c.costliestClassIncluded')).toBeNull();
    expect(d.unreadable.filter((p) => p.startsWith('accounts.'))).toEqual([]);
  });
});

describe('the projects\' readers: the console\'s listing, each pool tag and the linking override', () => {
  it('a tagged project is its pool, an untagged one null; public is true, private and unset are false (null)', async () => {
    const coord = store();
    coord.setLinking('project-a', { teamKey: null, override: 'public' }, 'test', 5);
    coord.setLinking('project-b', { teamKey: null, override: 'private' }, 'test', 5);
    const d = await docOf({ coord, projects: listedProjects([
      ['project-a', { state: 'tagged', name: 'pool-a' }], ['project-b', { state: 'untagged' }], ['project-c', { state: 'untagged' }],
    ]) });
    expect([d.at('projects.project-a.pool'), d.at('projects.project-b.pool'), d.at('projects.project-c.pool')]).toEqual(['pool-a', null, null]);
    expect([d.at('projects.project-a.treatAsPublic'), d.at('projects.project-b.treatAsPublic'), d.at('projects.project-c.treatAsPublic')])
      .toEqual([true, null, null]);
    expect(d.unreadable.filter((p) => p.startsWith('projects'))).toEqual([]);
  });
  it('a pool file that cannot be read or holds no pool name is unreadable for that project only', async () => {
    const d = await docOf({ projects: listedProjects([
      ['project-a', { state: 'unreadable' }], ['project-b', { state: 'malformed' }], ['project-c', { state: 'tagged', name: 'pool-b' }],
    ]) });
    expect(d.at('projects.project-a.pool')).toEqual(UNREADABLE);
    expect(d.at('projects.project-b.pool')).toEqual(UNREADABLE);
    expect(d.at('projects.project-c.pool')).toBe('pool-b');
    expect(d.unreadable).toEqual(expect.arrayContaining(['projects.project-a.pool', 'projects.project-b.pool']));
  });
  it('no coordination store: the override is unreadable, the pool still reads', async () => {
    const d = await docOf({ coord: null, projects: listedProjects([['project-a', { state: 'tagged', name: 'pool-a' }]]) });
    expect(d.at('projects.project-a.treatAsPublic')).toEqual(UNREADABLE);
    expect(d.at('projects.project-a.pool')).toBe('pool-a');
  });
  it('a listing that failed, or no listing at all, makes the projects section unreadable, never empty', async () => {
    const failed = await docOf({ projects: { list: async () => ({ ok: false, why: 'the projects root could not be listed' }) } });
    expect(failed.at('projects')).toEqual(UNREADABLE);
    expect(failed.unreadable).toContain('projects');
    const thrown = await docOf({ projects: { list: async () => { throw new Error('boom'); } } });
    expect(thrown.at('projects')).toEqual(UNREADABLE);
    const none = await docOf({});
    expect(none.at('projects')).toEqual(UNREADABLE);
  });
});

describe('review 6268\'s F1 (call 6401): a measured walk that could not read a project folder', () => {
  // The source the composition root fills: the walk's verdict first (`projectsListingVerdict`), then the listed projects.
  const walked = (listed: ProjectsListingRead): ProjectsSource => ({ list: async () => {
    const v = projectsListingVerdict(listed);
    return v.readable ? { ok: true, projects: [{ name: 'project-a', pool: { state: 'untagged' } }] } : { ok: false, why: v.why };
  } });
  const VIEW: AuthorityView = {
    designation: null, operatorRung: null, latches: new Map(), accountSet: null, modelClass: null, decisionRows: new Map(),
    consent: null, lastConfirm: null,
  };
  const planOne = (live: Awaited<ReturnType<typeof docOf>>['doc'], c: Change) => planSettings({
    live, body: { version: 1, changes: [c] }, changes: [resolveChange(c, entryFor(c.path)!)],
    written: new Set(['projects.<name>.pool']), checks: new Map(), stepUps: new Map(), held: () => undefined,
    authority: VIEW, decisionRows: () => null,
  }).lines.map((l) => [l.path, l.verdict, l.why]);
  it('reads the projects section unreadable, so a change to the unread project plans refused, unmeasured, never Do it there', async () => {
    const d = await docOf({ projects: walked({ registry: 'listed', walk: 'measured', unreadable: ['project-b'] }) });
    expect(d.at('projects')).toEqual(UNREADABLE);
    expect(d.unreadable).toContain('projects');
    expect(planOne(d.doc, { path: 'projects.project-b.pool', from: null, to: 'pool-a' }))
      .toEqual([['projects.project-b.pool', 'refused', 'unmeasured: a section above this key could not be read']]);
  });
  it('with every folder read, the listing stands and a project it does not hold plans Do it there', async () => {
    const d = await docOf({ projects: walked({ registry: 'listed', walk: 'measured', unreadable: [] }) });
    expect(d.at('projects.project-a.pool')).toBeNull();
    expect(planOne(d.doc, { path: 'projects.project-b.pool', from: null, to: 'pool-a' })[0]?.[1]).toBe('do-it-there');
  });
  it('the verdict names a count and no folder, and a failed listing or an unmeasured walk is unreadable too', () => {
    expect(projectsListingVerdict({ registry: 'listed', walk: 'measured', unreadable: ['project-b', 'project-c'] }))
      .toEqual({ readable: false, why: '2 project folders could not be read' });
    expect(projectsListingVerdict({ registry: 'unlistable', walk: 'measured', unreadable: [] }).readable).toBe(false);
    expect(projectsListingVerdict({ registry: 'listed', walk: 'unmeasured', unreadable: [] }).readable).toBe(false);
    expect(projectsListingVerdict({ registry: 'listed', walk: 'measured', unreadable: [] })).toEqual({ readable: true });
  });
});

describe('a caller of the check (D-9690): names shaped like tokens, against the live document these readers compose', () => {
  const IDS = ['npm_tools', `sk-${'research01'}`];
  it('passes with the live document, and is refused secret-shape without it', async () => {
    const { doc } = await docOf({ accounts: IDS.map((id) => account(id)), projects: listedProjects(IDS.map((id) => [id, { state: 'untagged' }])) });
    const text = JSON.stringify({ version: 1, revision: doc.revision, accounts: { npm_tools: { pool: 'pool-b' } }, projects: { [IDS[1]!]: { treatAsPublic: true } } });
    expect(checkDocumentText(text, doc).ok).toBe(true);
    const without = checkDocumentText(text);
    expect(without.ok).toBe(false);
    expect(without.ok ? [] : without.problems.map((p) => p.word)).toContain('secret-shape');
  });
});
