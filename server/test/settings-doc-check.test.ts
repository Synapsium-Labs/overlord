// Settings plan 2026-12-13, wave S1, Task 2 (spec 2026-12-08 §2.2): the document's check, its changes and its resolver.
// `checkDocumentText` is the browser's check and the server's first check, and it never echoes a value. Neutral names only:
// this repository is public.
import { describe, it, expect } from 'vitest';
import {
  changesOf, checkDocumentText, resolveChange, type SettingsDocument,
} from '../../shared/settingsDoc.js';
import { entryFor } from '../../shared/settingsCatalogue.js';
import { SWITCHES } from '../../shared/switches.js';

/** A token shape the shared masker counts (never a real one). */
const FIXTURE_TOKEN = `ghp_${'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'}`;

const live = (): SettingsDocument => ({
  version: 1, revision: 'c41f9a07',
  fleet: { update: { channel: null, auto: null, notify: null, pinnedTag: null }, approvalsOnSingleBox: null, workersCap: 'auto' },
  boxes: { 'node-1': { role: 'both', sessionSliceMemoryMax: 'auto' } },
  security: { signIn: true }, privacy: {},
  overlord: { modelClass: null, accountPools: 'auto', running: false, rung: 'advise', autoStart: null },
  decisionModel: { gates: { 'programme.pick': 'shadow' }, ceilings: { 'programme.pick': null } },
  accounts: { 'lane-a': { enabled: null, pool: 'pool-a', costliestClassIncluded: null } },
  projects: { 'project-a': { pool: null, treatAsPublic: null } },
  integrations: { testBox: { doItThere: 'the Test box card' } },
  secrets: { consolePassphrase: { set: true } },
  retiring: { automation: { rollIdle: null } },
  stops: { coordinationPaused: false },
  measured: { workersCap: 3 },
});
const text = (o: unknown): string => JSON.stringify(o, null, 2);

describe('checkDocumentText (S1 Task 2)', () => {
  it('a broken document answers not-json at line 1', () => {
    const r = checkDocumentText('{');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems).toHaveLength(1);
    expect(r.problems[0]!.word).toBe('not-json');
    expect(r.problems[0]!.at?.line).toBe(1);
  });

  it('an unknown key answers unknown-key, naming its path, at its line', () => {
    const r = checkDocumentText(text({ version: 1, revision: 'c41f9a07', fleet: { workersCapp: 3 } }));
    expect(r).toEqual({ ok: false, problems: [{ path: 'fleet.workersCapp', word: 'unknown-key', at: { line: 5, column: 5 } }] });
  });

  it('a secret that is not status answers secret-value', () => {
    const r = checkDocumentText(text({ version: 1, revision: 'c41f9a07', secrets: { consolePassphrase: { set: 'yes' } } }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems.map((p) => [p.path, p.word])).toEqual([['secrets.consolePassphrase', 'secret-value']]);
  });

  it('an export\'s unreadable mark under secrets answers bad-value, as in every other section (review 5959\'s F11)', () => {
    for (const key of ['consolePassphrase', 'linear:<name>']) {
      const r = checkDocumentText(text({ version: 1, revision: 'c41f9a07', secrets: { [key]: { unreadable: true } } }));
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.problems.map((p) => [p.path, p.word]), key).toEqual([[`secrets.${key}`, 'bad-value']]);
    }
  });

  it('a token shape in a project pool answers secret-shape, and the answer holds no part of it', () => {
    const r = checkDocumentText(text({ version: 1, revision: 'c41f9a07', projects: { 'project-a': { pool: FIXTURE_TOKEN } } }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems.map((p) => [p.path, p.word])).toEqual([['projects.project-a.pool', 'secret-shape']]);
    expect(JSON.stringify(r)).not.toContain(FIXTURE_TOKEN.slice(4, 12));
  });

  it('a paste with one section and a revision is accepted as a paste', () => {
    const r = checkDocumentText(text({ version: 1, revision: 'c41f9a07', overlord: { rung: 'chat' } }));
    expect(r).toEqual({ ok: true, paste: { version: 1, revision: 'c41f9a07', overlord: { rung: 'chat' } } });
  });

  it('a paste with no revision answers revision-missing', () => {
    const r = checkDocumentText(text({ version: 1, overlord: { rung: 'chat' } }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems.map((p) => p.word)).toEqual(['revision-missing']);
  });

  it('a version other than 1 answers version', () => {
    const r = checkDocumentText(text({ version: 2, revision: 'c41f9a07' }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems.map((p) => p.word)).toEqual(['version']);
  });

  it('null is accepted (back to the default); {"unreadable":true} answers bad-value', () => {
    expect(checkDocumentText(text({ version: 1, revision: 'r', overlord: { rung: null } })).ok).toBe(true);
    const r = checkDocumentText(text({ version: 1, revision: 'r', overlord: { rung: { unreadable: true } } }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems.map((p) => [p.path, p.word])).toEqual([['overlord.rung', 'bad-value']]);
  });

  it('a whole section an export marked unreadable answers bad-value when pasted', () => {
    const r = checkDocumentText(text({ version: 1, revision: 'r', accounts: { unreadable: true } }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems.map((p) => [p.path, p.word])).toEqual([['accounts', 'bad-value']]);
  });

  it('a value outside its words or bounds answers bad-value', () => {
    const r = checkDocumentText(text({ version: 1, revision: 'r', overlord: { rung: 'autonomous' }, fleet: { workersCap: 0 } }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    // In the text's order: `overlord` is written first.
    expect(r.problems.map((p) => [p.path, p.word])).toEqual([['overlord.rung', 'bad-value'], ['fleet.workersCap', 'bad-value']]);
  });

  it('F2: "auto" is accepted on an auto entry and refused on any other', () => {
    expect(checkDocumentText(text({ version: 1, revision: 'r', fleet: { workersCap: 'auto' } })).ok).toBe(true);
    expect(checkDocumentText(text({ version: 1, revision: 'r', boxes: { 'node-1': { sessionSliceMemoryMax: 'auto' } } })).ok)
      .toBe(true);
    const r = checkDocumentText(text({ version: 1, revision: 'r', overlord: { rung: 'auto' } }));
    expect(r.ok).toBe(false);
  });

  it("an export's test box pointer pasted back unchanged is accepted and plans nothing", () => {
    const doc = live();
    const r = checkDocumentText(text(doc));
    expect(r.ok).toBe(true);
    if (!r.ok || !('paste' in r)) return;
    expect(changesOf(doc, r.paste)).toEqual([]);
  });

  it('F3 (v): a test box key in a paste is accepted and becomes one change on the Test box pointer', () => {
    const r = checkDocumentText(text({ version: 1, revision: 'r', integrations: { testBox: { sshPort: 2222 } },
      retiring: { 'node-1': { CCRC_TESTBOX_POLL: '30' } } }));
    expect(r.ok).toBe(true);
    if (!r.ok || !('paste' in r)) return;
    const changes = changesOf(live(), r.paste);
    expect(changes.map((c) => c.path)).toEqual(['integrations.testBox', 'retiring.node-1.CCRC_TESTBOX_POLL']);
    for (const c of changes) {
      const e = entryFor(c.path)!;
      expect([e.path, e.write, e.place]).toEqual(['integrations.testBox', 'never', 'the Test box card']);
    }
  });

  it('a changes body is accepted as changes, with no revision', () => {
    const body = { version: 1, changes: [{ path: 'overlord.rung', from: 'advise', to: 'chat' }] };
    expect(checkDocumentText(text(body))).toEqual({ ok: true, changes: body });
  });

  it('a changes body naming an unknown key answers unknown-key', () => {
    const r = checkDocumentText(text({ version: 1, changes: [{ path: 'overlord.rungs', from: 'advise', to: 'chat' }] }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems.map((p) => [p.path, p.word])).toEqual([['overlord.rungs', 'unknown-key']]);
  });

  // Review 5952's F12: an unknown key is refused whatever it holds, an empty object included.
  it('an unknown key holding an empty object answers unknown-key', () => {
    const r = checkDocumentText(text({ version: 1, revision: 'c41f9a07', fleet: { bogus: {} } }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems.map((p) => [p.path, p.word])).toEqual([['fleet.bogus', 'unknown-key']]);
  });
  it('an empty section, and an empty object at a key with entries beneath it, are accepted and plan nothing', () => {
    const r = checkDocumentText(text({ version: 1, revision: 'c41f9a07', privacy: {}, accounts: { 'lane-a': {} }, decisionModel: { gates: {} } }));
    expect(r.ok).toBe(true);
    if (!r.ok || !('paste' in r)) return;
    expect(changesOf(live(), r.paste)).toEqual([]);
  });

  // Review 5952's F10: the release-tag kind (D-9666) both ways.
  it('a release tag at fleet.update.pinnedTag is accepted, and a word that is not one answers bad-value', () => {
    expect(checkDocumentText(text({ version: 1, revision: 'c41f9a07', fleet: { update: { pinnedTag: 'v1.2.3' } } })).ok).toBe(true);
    const r = checkDocumentText(text({ version: 1, revision: 'c41f9a07', fleet: { update: { pinnedTag: 'latest' } } }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems.map((p) => [p.path, p.word])).toEqual([['fleet.update.pinnedTag', 'bad-value']]);
  });
});

describe('the paste check\'s secret scan (review 5952\'s F4)', () => {
  // Fixture shapes the credential masks count (never real ones); each case names a fragment the answer must not hold.
  const SECRETS: readonly [string, string, string][] = [
    ['an Anthropic key', `sk-ant-api03-${'FIXTURE-NOT-A-KEY'}`, 'FIXTURE-NOT'],
    ['a JWT', `eyJ${'fixtureA0'}.eyJ${'fixtureB1'}.${'fixtureC2'}`, 'fixtureB1'],
    ['a PEM private-key block', ['-----BEGIN PRIVATE KEY-----', 'MIIBfixturefixture', '-----END PRIVATE KEY-----'].join('\n'), 'MIIBfixture'],
  ];
  const refused = (r: ReturnType<typeof checkDocumentText>, fragment: string): [string, string][] => {
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain(fragment);
    return r.ok ? [] : r.problems.map((p) => [p.path, p.word]);
  };

  it.each(SECRETS)('%s at a text entry answers secret-shape', (_name, secret, fragment) => {
    const r = checkDocumentText(text({ version: 1, revision: 'c41f9a07', boxes: { 'node-1': { publicName: secret } } }));
    expect(refused(r, fragment)).toEqual([['boxes.node-1.publicName', 'secret-shape']]);
  });

  it.each(SECRETS)('%s under the test box pointer answers secret-shape', (_name, secret, fragment) => {
    const r = checkDocumentText(text({ version: 1, revision: 'c41f9a07', integrations: { testBox: { sshHost: secret } } }));
    expect(refused(r, fragment)).toEqual([['integrations.testBox.sshHost', 'secret-shape']]);
  });

  it.each(SECRETS)('%s in a change\'s from answers secret-shape', (_name, secret, fragment) => {
    const r = checkDocumentText(text({ version: 1, changes: [{ path: 'boxes.node-1.publicName', from: secret, to: null }] }));
    expect(refused(r, fragment)).toEqual([['boxes.node-1.publicName', 'secret-shape']]);
  });

  it('an unknown key or change path holding a secret is refused secret-shape, its secret masked out of the path', () => {
    // Review 5959's F1: every key is scanned before the check descends into it, so a secret key is `secret-shape` before
    // it is `unknown-key` (round 1 answered `unknown-key` here, its path masked as now).
    const [, secret, fragment] = SECRETS[0]!;
    const keyed = refused(checkDocumentText(text({ version: 1, revision: 'c41f9a07', fleet: { [secret]: 3 } })), fragment);
    expect(keyed.map(([, word]) => word)).toEqual(['secret-shape']);
    expect(keyed[0]![0]).toMatch(/^fleet\./);
    const changed = refused(checkDocumentText(text({ version: 1, changes: [{ path: `overlord.${secret}`, from: 1, to: 2 }] })), fragment);
    expect(changed.map(([, word]) => word)).toEqual(['secret-shape']);
  });

  it('every text in an export the check accepted before is still accepted', () => {
    expect(checkDocumentText(text(live())).ok).toBe(true);
  });

  // Review 5959's F1: a key that fills a placeholder of the catalogue is the person's own text. Review Focus 2 names a token
  // typed into a project name, and a project name is only ever a key.
  it('the plan\'s own case: a token as a project name answers secret-shape, and the answer holds no part of it', () => {
    const got = refused(checkDocumentText(text({ version: 1, revision: 'c41f9a07', projects: { [FIXTURE_TOKEN]: { treatAsPublic: true } } })),
      FIXTURE_TOKEN.slice(4, 12));
    expect(got.map(([, word]) => word)).toEqual(['secret-shape']);
    expect(got[0]![0]).toMatch(/^projects\./);
  });

  const PLACES: readonly [string, (secret: string) => Record<string, unknown>, string][] = [
    ['an account id', (s) => ({ accounts: { [s]: { pool: 'pool-a' } } }), 'accounts.'],
    ['a node', (s) => ({ boxes: { [s]: { publicName: 'box-a' } } }), 'boxes.'],
    ['a decision row', (s) => ({ decisionModel: { gates: { [s]: 'shadow' } } }), 'decisionModel.gates.'],
    ['a retiring node', (s) => ({ retiring: { [s]: { CCRC_GRAPH_BUDGET: 'auto' } } }), 'retiring.'],
    ['a lane row', (s) => ({ retiring: { lanes: { [s]: 'shadow' } } }), 'retiring.lanes.'],
    ['a Linear slot name', (s) => ({ secrets: { [`linear:${s}`]: { set: true } } }), 'secrets.'],
  ];
  it.each(PLACES)('a secret as %s answers secret-shape, naming the masked path', (_place, build, prefix) => {
    for (const [name, secret, fragment] of SECRETS) {
      const got = refused(checkDocumentText(text({ version: 1, revision: 'c41f9a07', ...build(secret) })), fragment);
      expect(got.map(([, word]) => word), name).toEqual(['secret-shape']);
      expect(got[0]![0].startsWith(prefix), name).toBe(true);
    }
  });

  it.each(SECRETS)('%s in a change\'s path answers secret-shape, whole or by segment', (_name, secret, fragment) => {
    const r = checkDocumentText(text({ version: 1, changes: [{ path: `projects.${secret}.pool`, from: null, to: 'pool-a' }] }));
    const got = refused(r, fragment);
    expect(got.map(([, word]) => word)).toEqual(['secret-shape']);
    expect(got[0]![0]).toMatch(/^projects\./);
  });

  it('changesOf never returns a path that carries a secret whole (review 5959\'s F1)', () => {
    for (const [name, secret, fragment] of SECRETS) {
      const paste = { version: 1 as const, revision: 'c41f9a07', accounts: { 'lane-a': { pool: 'pool-b' }, [secret]: { pool: 'pool-b' } } };
      const out = changesOf(live(), paste);
      expect(JSON.stringify(out), name).not.toContain(fragment);
      expect(out, name).toEqual([{ path: 'accounts.lane-a.pool', from: 'pool-a', to: 'pool-b' }]);
    }
  });

  it('a JWT spread over nested keys is found in the path they make, by the check and by changesOf (review 5959\'s F1)', () => {
    // No one key holds it: the account id `<id>` of `accounts.<id>.pool` matches the three keys joined with their dots.
    const paste = { version: 1 as const, revision: 'c41f9a07', accounts: { eyJfixtureA0: { eyJfixtureB1: { fixtureC2: { pool: 'pool-b' } } } } };
    expect(refused(checkDocumentText(text(paste)), 'fixtureB1').map(([, word]) => word)).toEqual(['secret-shape']);
    expect(changesOf(live(), paste)).toEqual([]);
  });

  it.each(SECRETS)('%s as the revision answers secret-shape (review 5959\'s F2)', (_name, secret, fragment) => {
    expect(refused(checkDocumentText(text({ version: 1, revision: secret })), fragment)).toEqual([['revision', 'secret-shape']]);
  });
});

describe('changesOf (S1 Task 2)', () => {
  it('returns only keys present and different, and none under stops or measured', () => {
    const paste = {
      version: 1 as const, revision: 'c41f9a07',
      overlord: { rung: 'chat', running: false },
      accounts: { 'lane-a': { pool: 'pool-b' } },
      stops: { coordinationPaused: true },
      measured: { workersCap: 9 },
    };
    expect(changesOf(live(), paste)).toEqual([
      { path: 'overlord.rung', from: 'advise', to: 'chat' },
      { path: 'accounts.lane-a.pool', from: 'pool-a', to: 'pool-b' },
    ]);
  });
});

describe('resolveChange (S1 Task 2, F2, F4)', () => {
  it('null becomes a value entry\'s literal', () => {
    const e = entryFor('accounts.lane-a.costliestClassIncluded')!;
    expect(resolveChange({ path: e.path, from: true, to: null }, e).to).toEqual({ value: false });
  });
  it('null becomes a switch entry\'s row default', () => {
    const e = entryFor('overlord.rung')!;
    expect(resolveChange({ path: 'overlord.rung', from: 'advise', to: null }, e).to)
      .toEqual({ value: SWITCHES['overlord-rung'].default });
  });
  it('null and "auto" on an auto entry, a box key included, both become {clear:true}', () => {
    for (const p of ['fleet.workersCap', 'boxes.node-1.sessionSliceMemoryMax', 'retiring.node-1.CCRC_GRAPH_BUDGET']) {
      const e = entryFor(p)!;
      expect(e.default.kind, p).toBe('auto');
      expect(resolveChange({ path: p, from: '4', to: null }, e).to, p).toEqual({ clear: true });
      expect(resolveChange({ path: p, from: '4', to: 'auto' }, e).to, p).toEqual({ clear: true });
    }
  });
  it('any other value is carried as it is', () => {
    const e = entryFor('fleet.workersCap')!;
    expect(resolveChange({ path: 'fleet.workersCap', from: 'auto', to: 5 }, e)).toEqual({
      path: 'fleet.workersCap', from: 'auto', to: { value: 5 },
    });
  });
});
