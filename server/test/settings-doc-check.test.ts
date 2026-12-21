// Settings plan 2026-12-13, wave S1, Task 2 (spec 2026-12-08 §2.2): the document's check, its changes and its resolver.
// `checkDocumentText` is the browser's check and the server's first check, and it never echoes a value. Neutral names only:
// this repository is public.
import { describe, it, expect } from 'vitest';
import {
  SETTINGS_DOC_MAX_CHARS, SETTINGS_DOC_MAX_DEPTH, SETTINGS_DOC_MAX_KEY_CHARS, SETTINGS_DOC_MAX_KEYS, SETTINGS_DOC_MAX_PATH_CHARS,
  SETTINGS_DOC_MAX_PATH_SEGMENTS, SETTINGS_DOC_MAX_PROBLEMS, SETTINGS_DOC_MAX_STRING_CHARS, SETTINGS_DOC_MAX_WHITESPACE_RUN,
  changesOf, checkDocumentText, liveValueAt, resolveChange, valueFits, type SettingsDocument,
} from '../../shared/settingsDoc.js';
import { SETTINGS_CATALOGUE, UNREADABLE, entryFor, wordsOf, type SettingEntry } from '../../shared/settingsCatalogue.js';
import { SWITCHES } from '../../shared/switches.js';
import { composeDocument } from '../src/settings/compose.js';
import { example1, reading } from './settingsFixture.js';
import { oneString, packedKeys, packedStrings, shapeC, shapeD2, shapeE, shapeP } from './settingsDocShapes.js';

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
    expect(checkDocumentText(text({ version: 1, revision: 'c41f9a07', overlord: { rung: null } })).ok).toBe(true);
    const r = checkDocumentText(text({ version: 1, revision: 'c41f9a07', overlord: { rung: { unreadable: true } } }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems.map((p) => [p.path, p.word])).toEqual([['overlord.rung', 'bad-value']]);
  });

  it('a whole section an export marked unreadable answers bad-value when pasted', () => {
    const r = checkDocumentText(text({ version: 1, revision: 'c41f9a07', accounts: { unreadable: true } }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems.map((p) => [p.path, p.word])).toEqual([['accounts', 'bad-value']]);
  });

  it('a value outside its words or bounds answers bad-value', () => {
    const r = checkDocumentText(text({ version: 1, revision: 'c41f9a07', overlord: { rung: 'autonomous' }, fleet: { workersCap: 0 } }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    // In the text's order: `overlord` is written first.
    expect(r.problems.map((p) => [p.path, p.word])).toEqual([['overlord.rung', 'bad-value'], ['fleet.workersCap', 'bad-value']]);
  });

  it('F2: "auto" is accepted on an auto entry and refused on any other', () => {
    expect(checkDocumentText(text({ version: 1, revision: 'c41f9a07', fleet: { workersCap: 'auto' } })).ok).toBe(true);
    expect(checkDocumentText(text({ version: 1, revision: 'c41f9a07', boxes: { 'node-1': { sessionSliceMemoryMax: 'auto' } } })).ok)
      .toBe(true);
    const r = checkDocumentText(text({ version: 1, revision: 'c41f9a07', overlord: { rung: 'auto' } }));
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
    const r = checkDocumentText(text({ version: 1, revision: 'c41f9a07', integrations: { testBox: { sshPort: 2222 } },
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

// Settings plan 2026-12-13, wave S2: the must-closes the coordinator ruled on S1's last review (review 5961), each before
// the first door that runs the check on a paste registers.
describe('S2 must-closes on the paste check (review 5961)', () => {
  const USERINFO = 'https://@hunter2@host';
  const refusedWords = (r: ReturnType<typeof checkDocumentText>, fragment: string): string[] => {
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain(fragment);
    return r.ok ? [] : r.problems.map((p) => p.word);
  };

  // F1: `url-userinfo` refuses a dot before a URL, so a userinfo that starts with `@` is counted in a key or a segment
  // alone and not in the dotted path. Each of the review's three inputs is refused, and no answer carries the secret.
  it('F1: a userinfo key starting with "@" is refused, its secret masked out of the path', () => {
    expect(refusedWords(checkDocumentText(text({ version: 1, revision: 'c41f9a07',
      accounts: { lane_1: { [USERINFO]: { pool: 'pool-a' } } } })), 'hunter2')).toEqual(['secret-shape']);
  });
  it('F1: the same in a change\'s path is refused, its secret masked out of the path', () => {
    expect(refusedWords(checkDocumentText(text({ version: 1,
      changes: [{ path: `accounts.lane_1.${USERINFO}.pool`, from: null, to: 'pool-a' }] })), 'hunter2')).toEqual(['secret-shape']);
  });
  it('F1: the same in a dotted key is refused, and changesOf returns no path carrying it', () => {
    const paste = { version: 1 as const, revision: 'c41f9a07', accounts: { [`lane_1.${USERINFO}`]: { pool: 'pool-a' } } };
    expect(refusedWords(checkDocumentText(text(paste)), 'hunter2')).toEqual(['secret-shape']);
    expect(JSON.stringify(changesOf(live(), paste))).not.toContain('hunter2');
  });
  it('F7: a userinfo that spans a dot inside one key is refused, and changesOf returns no path carrying it', () => {
    // The key holds a dot inside its userinfo, so no one segment is the whole secret.
    const paste = { version: 1 as const, revision: 'c41f9a07', accounts: { lane_1: { 'https://@hun.ter2@host': { pool: 'pool-a' } } } };
    expect(refusedWords(checkDocumentText(text(paste)), 'ter2')).toEqual(['secret-shape']);
    expect(JSON.stringify(changesOf(live(), paste))).not.toContain('ter2');
  });

  // F2: an id the roster accepts may look like a token prefix to the masker. A key the live document itself holds is the
  // server's own text, so it is accepted, and an export of it round-trips.
  const IDS = ['npm_tools', 'pypi-mirror', 'xapp-demo', `sk-${'research01'}`];
  const withIds = (): SettingsDocument => {
    const doc = live();
    doc.accounts = Object.fromEntries(IDS.map((id) => [id, { enabled: null, pool: 'pool-a', costliestClassIncluded: null }]));
    doc.projects = Object.fromEntries(IDS.map((id) => [id, { pool: null, treatAsPublic: null }]));
    return doc;
  };
  it('F2: an export holding such ids passes the check against the live document it came from', () => {
    expect(checkDocumentText(text(withIds()), withIds())).toEqual({ ok: true, paste: withIds() });
  });
  it('F2: a change to such an account plans its path, in a paste and in a changes body', () => {
    const paste = { version: 1 as const, revision: 'c41f9a07', accounts: { npm_tools: { pool: 'pool-b' } } };
    expect(checkDocumentText(text(paste), withIds()).ok).toBe(true);
    expect(changesOf(withIds(), paste)).toEqual([{ path: 'accounts.npm_tools.pool', from: 'pool-a', to: 'pool-b' }]);
    const changes = { version: 1, changes: [{ path: 'accounts.pypi-mirror.pool', from: 'pool-a', to: 'pool-b' }] };
    expect(checkDocumentText(text(changes), withIds()).ok).toBe(true);
  });
  it('F2: the same ids with no live document holding them are still refused (fail closed)', () => {
    for (const id of IDS) {
      const r = checkDocumentText(text({ version: 1, revision: 'c41f9a07', accounts: { [id]: { pool: 'pool-a' } } }));
      expect(r.ok, id).toBe(false);
    }
  });

  // F3: below a catalogue leaf every key was tested alone, so a JWT spread over nested keys passed there.
  it('F3: a JWT spread over nested keys below a catalogue leaf is refused', () => {
    const nested = { eyJfixtureA0: { eyJfixtureB1: { fixtureC2: 1 } } };
    for (const doc of [{ integrations: { testBox: nested } }, { stops: { coordinationPaused: nested } }]) {
      expect(refusedWords(checkDocumentText(text({ version: 1, revision: 'c41f9a07', ...doc })), 'fixtureB1')).toEqual(['secret-shape']);
    }
  });

  // F4: the top-level key is scanned too.
  it('F4: a secret-shaped top-level key is refused secret-shape, in a paste and in a changes body', () => {
    const key = `eyJ${'fixtureA0'}.eyJ${'fixtureB1'}.${'fixtureC2'}`;
    expect(refusedWords(checkDocumentText(text({ version: 1, revision: 'c41f9a07', [key]: {} })), 'fixtureB1')).toEqual(['secret-shape']);
    expect(refusedWords(checkDocumentText(text({ version: 1, changes: [], [key]: 1 })), 'fixtureB1')).toEqual(['secret-shape']);
  });

  // F10: the paste's size and depth are capped before the check walks it.
  it('F10: a text over the size cap is refused too-large before it is read', () => {
    const big = text({ version: 1, revision: 'c41f9a07', integrations: { testBox: { note: 'x'.repeat(SETTINGS_DOC_MAX_CHARS) } } });
    expect(checkDocumentText(big)).toEqual({ ok: false, problems: [{ path: '', word: 'too-large', at: { line: 1, column: 1 } }] });
  });
  it('F10: a value nested past the depth cap is refused too-large, and a deep paste is answered quickly', () => {
    let deep: unknown = 1;
    for (let n = 0; n < 1500; n++) deep = { [`k${n}`]: deep };
    const started = Date.now();
    const r = checkDocumentText(JSON.stringify({ version: 1, revision: 'c41f9a07', integrations: { testBox: deep } }));
    expect(Date.now() - started).toBeLessThan(1000);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems.map((p) => p.word)).toEqual(['too-large']);
    expect(r.problems[0]!.path.split('.').length).toBeLessThanOrEqual(SETTINGS_DOC_MAX_DEPTH);
  });

  // F11's second half: the revision is 8 hex, checked before anything echoes it.
  it('F11: a revision that is not 8 hex answers bad-value at revision', () => {
    for (const revision of ['latest', 'C41F9A07', 'c41f9a0', 'c41f9a07a']) {
      const r = checkDocumentText(text({ version: 1, revision }));
      expect(r.ok, revision).toBe(false);
      if (r.ok) return;
      expect(r.problems.map((p) => [p.path, p.word]), revision).toEqual([['revision', 'bad-value']]);
    }
  });

  // Round 2's F10: a dotted key on the paste side plans the live value at that path as its `from`.
  it('a dotted paste key plans the true from of the key the live document holds', () => {
    const doc = live();
    doc.accounts = { 'a.b': { enabled: null, pool: 'pool-a', costliestClassIncluded: null } };
    const paste = { version: 1 as const, revision: 'c41f9a07', accounts: { a: { 'b.pool': 'pool-b' } } };
    expect(changesOf(doc, paste)).toEqual([{ path: 'accounts.a.b.pool', from: 'pool-a', to: 'pool-b' }]);
    expect(liveValueAt(doc, 'accounts.a.b.pool')).toBe('pool-a');
    expect(liveValueAt(doc, 'accounts.a.c.pool')).toBeUndefined();
  });
});

describe('S2: the fix round of review 5989 on the paste check', () => {
  const MARK = { unreadable: true };
  const JWT = `eyJ${'fixtureA0'}.eyJ${'fixtureB1'}.${'fixtureC2'}`;
  /** The problem words and the `more` count of a refused text, or 'ok'. */
  const answer = (r: ReturnType<typeof checkDocumentText>): unknown => (r.ok ? 'ok' : { words: r.problems.map((p) => [p.path, p.word]), more: r.more });
  /** The check's answer and how long it took, in ms. */
  const timed = (t: string): { r: ReturnType<typeof checkDocumentText>; ms: number } => {
    const started = performance.now();
    const r = checkDocumentText(t);
    return { r, ms: performance.now() - started };
  };

  // F1: the export's own marks pass where the live document holds them; a mark anywhere else is still refused.
  it('F1: a mark at a key whose live value is the same mark is accepted, at a leaf, under secrets and at a collection', () => {
    const doc = live();
    (doc.fleet as Record<string, unknown>)['approvalsOnSingleBox'] = MARK;
    doc.secrets = { consolePassphrase: MARK };
    doc.projects = MARK;
    expect(answer(checkDocumentText(text(doc), doc))).toBe('ok');
    expect(changesOf(doc, { ...doc })).toEqual([]);
  });
  it('F1: a mark pasted at a key whose live value is readable is still refused bad-value', () => {
    const doc = live();
    const paste = { ...doc, overlord: { ...(doc.overlord as Record<string, unknown>), rung: MARK } };
    expect(answer(checkDocumentText(text(paste), doc))).toEqual({ words: [['overlord.rung', 'bad-value']], more: undefined });
    expect(answer(checkDocumentText(text({ ...doc, projects: MARK }), doc))).toEqual({ words: [['projects', 'bad-value']], more: undefined });
    // Without a live document every mark is refused, as before.
    expect(answer(checkDocumentText(text({ version: 1, revision: 'c41f9a07', secrets: { consolePassphrase: MARK } }))))
      .toEqual({ words: [['secrets.consolePassphrase', 'bad-value']], more: undefined });
  });

  // F3: each width cap, and the reviewer's two shapes at the size cap, answered in under 2 s (they cost 77 s and about 8
  // minutes before). The bound is loose on purpose, so a loaded box does not flake it.
  it('F3: a key longer than the key cap is refused too-large, naming the object that holds it; one at the cap is read', () => {
    const over = 'k'.repeat(SETTINGS_DOC_MAX_KEY_CHARS + 1);
    expect(answer(checkDocumentText(text({ version: 1, revision: 'c41f9a07', accounts: { [over]: { pool: 'pool-a' } } }))))
      .toEqual({ words: [['accounts', 'too-large']], more: undefined });
    const at = 'k'.repeat(SETTINGS_DOC_MAX_KEY_CHARS);
    expect(answer(checkDocumentText(text({ version: 1, revision: 'c41f9a07', accounts: { [at]: { pool: 'pool-a' } } })))).toBe('ok');
  });
  it('F3: more keys than the key cap, an array\'s elements counted, is refused too-large', () => {
    const many = Object.fromEntries(Array.from({ length: SETTINGS_DOC_MAX_KEYS }, (_, n) => [`p${n}`, { pool: null }]));
    expect(answer(checkDocumentText(text({ version: 1, revision: 'c41f9a07', projects: many }))))
      .toEqual({ words: [['projects', 'too-large']], more: undefined });
    const list = Array.from({ length: SETTINGS_DOC_MAX_KEYS }, () => 'pool-a');
    expect(answer(checkDocumentText(text({ version: 1, revision: 'c41f9a07', projects: { 'project-a': { pool: list } } }))))
      .toEqual({ words: [['projects.project-a.pool', 'too-large']], more: undefined });
  });
  it('F3: a changes path past the segment cap or the character cap is refused too-large at its element', () => {
    const segs = Array.from({ length: SETTINGS_DOC_MAX_PATH_SEGMENTS + 1 }, () => 'a').join('.');
    const chars = `accounts.${'a'.repeat(SETTINGS_DOC_MAX_PATH_CHARS)}.pool`;
    for (const p of [segs, chars]) {
      expect(answer(checkDocumentText(text({ version: 1, changes: [{ path: 'overlord.rung', from: null, to: 'chat' }, { path: p, from: null, to: 1 }] }))))
        .toEqual({ words: [['changes.1', 'too-large']], more: undefined });
    }
  });
  it('F3: one long key with many children, at the size cap, is answered in under 2 s', () => {
    // The reviewer's shape, `{accounts:{[long key]:{k0:0,…}}}`, grown to the size cap: a 55 000-character key and 18 000
    // children, written without indentation.
    const children = Object.fromEntries(Array.from({ length: 18_000 }, (_, n) => [`k${n}`, 0]));
    const t = JSON.stringify({ version: 1, revision: 'abcdef12', accounts: { ['a'.repeat(55_000)]: children } });
    expect(t.length).toBeGreaterThan(SETTINGS_DOC_MAX_CHARS * 0.9);
    expect(t.length).toBeLessThanOrEqual(SETTINGS_DOC_MAX_CHARS);
    const { r, ms } = timed(t);
    expect(answer(r)).toEqual({ words: [['accounts', 'too-large']], more: undefined });
    expect(ms).toBeLessThan(2000);
  });
  it('F3: a key at the key cap holding children up to the key count is answered in under 2 s, naming 100 problems and counting the rest', () => {
    const n = SETTINGS_DOC_MAX_KEYS - 4;   // version, revision, accounts and the long key take the other four
    const children = Object.fromEntries(Array.from({ length: n }, (_, k) => [`k${k}`, 0]));
    const { r, ms } = timed(text({ version: 1, revision: 'abcdef12', accounts: { ['a'.repeat(SETTINGS_DOC_MAX_KEY_CHARS)]: children } }));
    expect(ms).toBeLessThan(2000);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems).toHaveLength(SETTINGS_DOC_MAX_PROBLEMS);
    expect(new Set(r.problems.map((p) => p.word))).toEqual(new Set(['unknown-key']));
    expect(r.more).toBe(n - SETTINGS_DOC_MAX_PROBLEMS);
  });
  it('F3: a JWT path with many ".a" segments, at the size cap, is answered in under 2 s; one within the caps is secret-shape', () => {
    const tail = '.a'.repeat(Math.floor((SETTINGS_DOC_MAX_CHARS - 200) / 2));
    const { r, ms } = timed(JSON.stringify({ version: 1, changes: [{ path: `${JWT}${tail}`, from: null, to: 1 }] }));
    expect(answer(r)).toEqual({ words: [['changes.0', 'too-large']], more: undefined });
    expect(ms).toBeLessThan(2000);
    const within = timed(JSON.stringify({ version: 1, changes: [{ path: `${JWT}${'.a'.repeat(SETTINGS_DOC_MAX_PATH_SEGMENTS - 4)}`, from: null, to: 1 }] }));
    expect(within.ms).toBeLessThan(2000);
    expect(within.r.ok).toBe(false);
    if (within.r.ok) return;
    expect(within.r.problems.map((p) => p.word)).toEqual(['secret-shape']);
    expect(JSON.stringify(within.r)).not.toContain('fixtureB1');
  });

  // A8: a key repeated in one object is placed at the copy `JSON.parse` keeps, its last.
  it('A8: a problem in the second copy of a repeated key is placed at the second copy', () => {
    const t = '{\n  "version": 1,\n  "revision": "c41f9a07",\n  "overlord": {\n    "rung": "advise",\n    "rung": "not-a-rung"\n  }\n}';
    const r = checkDocumentText(t);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems).toEqual([{ path: 'overlord.rung', word: 'bad-value', at: { line: 6, column: 5 } }]);
  });
});

// Review 6005: the check's cost is linear in the text's length (F1), and the locator never recurses past the depth cap
// (F4). Every structural cap runs before any secret scan, in two passes over the text and one over the changes lines'
// paths (review 6018's F4), a key's own path is held to the caps a changes line's `path` has, and a refusal names a path
// the caps bound. The scaling test is `settings-doc-scaling.test.ts`, which counts the masker's calls.
describe('S2: the fix round of review 6005 on the paste check', () => {
  const JWT_PARTS = [`eyJ${'fixtureA0'}`, `eyJ${'fixtureB1'}`, `${'fixtureC2'}`] as const;
  const head = { version: 1, revision: 'abcdef12' };
  /** `{k0: {k1: {… bottom}}}`. */
  const chainOf = (keys: readonly string[], bottom: unknown): unknown => keys.reduceRight<unknown>((v, k) => ({ [k]: v }), bottom);
  const leavesOf = (n: number): Record<string, number> => Object.fromEntries(Array.from({ length: n }, (_, k) => [`l${k}`, 0]));
  const timed = (t: string): { r: ReturnType<typeof checkDocumentText>; ms: number } => {
    const started = performance.now();
    const r = checkDocumentText(t);
    return { r, ms: performance.now() - started };
  };
  const words = (r: ReturnType<typeof checkDocumentText>): unknown => (r.ok ? 'ok' : r.problems.map((p) => [p.path, p.word]));
  /** A walk that ran over every leaf: 100 problems named, all `unknown-key`, and the rest counted. */
  const walkedAll = (r: ReturnType<typeof checkDocumentText>, leaves: number): void => {
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems).toHaveLength(SETTINGS_DOC_MAX_PROBLEMS);
    expect(new Set(r.problems.map((p) => p.word))).toEqual(new Set(['unknown-key']));
    expect(r.more).toBe(leaves - SETTINGS_DOC_MAX_PROBLEMS);
  };

  // F1 point 2, and F5 (ii): each cap passes at the cap and refuses one over, so a `>` turned `>=` goes red.
  it('a key\'s own path of 32 segments is read, and one of 33 is refused too-large, naming the object that holds it', () => {
    // accounts, a key of n segments, and a leaf: n + 2 segments.
    const at = (segments: number): string => Array.from({ length: segments - 2 }, (_, k) => `s${k}`).join('.');
    expect(words(checkDocumentText(JSON.stringify({ ...head, accounts: { [at(32)]: { l: 0 } } })))).toEqual([[`accounts.${at(32)}.l`, 'unknown-key']]);
    expect(words(checkDocumentText(JSON.stringify({ ...head, accounts: { [at(33)]: { l: 0 } } })))).toEqual([[`accounts.${at(33)}`, 'too-large']]);
  });
  it('a key\'s own path of 1024 characters is read, and one of 1025 is refused too-large, naming the object that holds it', () => {
    // accounts, four keys of 200 characters, a fifth that makes up the length, and the leaf `l`.
    const keys = (length: number): string[] => {
      const four = ['a', 'b', 'c', 'd'].map((c) => c.repeat(200));
      const fifth = length - ['accounts', ...four].join('.').length - '..l'.length;
      return [...four, 'e'.repeat(fifth)];
    };
    for (const length of [SETTINGS_DOC_MAX_PATH_CHARS, SETTINGS_DOC_MAX_PATH_CHARS + 1]) {
      const path = ['accounts', ...keys(length), 'l'].join('.');
      expect(path.length).toBe(length);
      const r = checkDocumentText(JSON.stringify({ ...head, accounts: chainOf(keys(length), { l: 0 }) }));
      if (length === SETTINGS_DOC_MAX_PATH_CHARS) expect(words(r)).toEqual([[path, 'unknown-key']]);
      else expect(words(r)).toEqual([[path.slice(0, -'.l'.length), 'too-large']]);
    }
  });
  it('a changes path of 32 segments and of 1024 characters is read, and one of 33 or 1025 is refused too-large at its element', () => {
    const segments = (n: number): string => Array.from({ length: n }, () => 'a').join('.');
    const chars = (n: number): string => `accounts.${'a'.repeat(n - 'accounts..pool'.length)}.pool`;
    expect(chars(SETTINGS_DOC_MAX_PATH_CHARS)).toHaveLength(SETTINGS_DOC_MAX_PATH_CHARS);
    const body = (path: string): string => JSON.stringify({ version: 1, changes: [{ path, from: null, to: 'pool-a' }] });
    expect(words(checkDocumentText(body(segments(SETTINGS_DOC_MAX_PATH_SEGMENTS))))).toEqual([[segments(SETTINGS_DOC_MAX_PATH_SEGMENTS), 'unknown-key']]);
    expect(words(checkDocumentText(body(chars(SETTINGS_DOC_MAX_PATH_CHARS))))).toBe('ok');
    for (const over of [segments(SETTINGS_DOC_MAX_PATH_SEGMENTS + 1), chars(SETTINGS_DOC_MAX_PATH_CHARS + 1)]) {
      expect(words(checkDocumentText(body(over)))).toEqual([['changes.0', 'too-large']]);
    }
  });
  it('a key of 256 characters is read, and one of 257 is refused too-large, naming the object that holds it', () => {
    for (const length of [SETTINGS_DOC_MAX_KEY_CHARS, SETTINGS_DOC_MAX_KEY_CHARS + 1]) {
      const key = 'k'.repeat(length);
      const r = checkDocumentText(JSON.stringify({ ...head, fleet: { [key]: 0 } }));
      expect(words(r)).toEqual(length === SETTINGS_DOC_MAX_KEY_CHARS ? [[`fleet.${key}`, 'unknown-key']] : [['fleet', 'too-large']]);
    }
  });

  // F1's five shapes, each built at the widest the caps admit, each under 2 s under `ccrc test` (loose on purpose).
  it('(a) dotted keys: the reviewer\'s chain is refused at once, and the widest chain the caps admit over 4000 leaves is walked in under 2 s', () => {
    for (const keys of [
      Array.from({ length: 10 }, (_, j) => `${'b.'.repeat(124)}b${j}`),   // 250 characters, 125 segments each (13 s before)
      Array.from({ length: 10 }, () => '.'.repeat(255)),                  // 256 segments each (17 s before)
    ]) {
      const { r, ms } = timed(JSON.stringify({ ...head, accounts: chainOf(keys, leavesOf(4000)) }));
      expect(words(r)).toEqual([['accounts', 'too-large']]);
      expect(ms).toBeLessThan(2000);
    }
    // Six keys of 149 characters and 5 segments each: the leaf's path is 32 segments, the cap, and 914 characters.
    const keys = Array.from({ length: 6 }, (_, j) => ['a', 'b', 'c', 'd'].map((c) => c.repeat(29)).concat(String(j).padStart(29, 'e')).join('.'));
    const { r, ms } = timed(JSON.stringify({ ...head, accounts: chainOf(keys, leavesOf(4000)) }));
    expect(['accounts', ...keys, 'l0'].join('.').split('.')).toHaveLength(SETTINGS_DOC_MAX_PATH_SEGMENTS);
    walkedAll(r, 4000);
    expect(ms).toBeLessThan(2000);
  });
  it('(b) a huge key before the depth refusal is refused by the key cap, naming the object that holds it, never the key', () => {
    // The reviewer's `["password=", "."×N, then 11 short keys]`, 13 deep: 16.5 s at N = 32 000 before, quadratic.
    for (const n of [32_000, SETTINGS_DOC_MAX_CHARS - 200]) {
      const keys = ['password=', '.'.repeat(n), ...Array.from({ length: 11 }, (_, k) => `k${k}`)];
      const { r, ms } = timed(JSON.stringify({ ...head, ...(chainOf(keys, {}) as Record<string, unknown>) }));
      expect(words(r)).toEqual([['password=', 'too-large']]);
      expect(ms).toBeLessThan(2000);
    }
  });
  it('(c) one object at the key-count cap, its keys as long as the size cap lets them be, is walked in under 2 s', () => {
    const n = SETTINGS_DOC_MAX_KEYS - 3;   // version, revision and projects take the other three
    const projects = Object.fromEntries(Array.from({ length: n }, (_, k) => [String(k).padStart(56, 'p'), 0]));
    const t = JSON.stringify({ ...head, projects });
    expect(t.length).toBeGreaterThan(SETTINGS_DOC_MAX_CHARS * 0.9);
    expect(t.length).toBeLessThanOrEqual(SETTINGS_DOC_MAX_CHARS);
    const { r, ms } = timed(t);
    walkedAll(r, n);
    expect(ms).toBeLessThan(2000);
  });
  it('(d) one chain at the depth cap, its path near the character cap, over 4000 leaves is walked in under 2 s', () => {
    // accounts and ten keys of 84 characters: the deepest object is 11 keys down, the leaves 12, the cap.
    const keys = Array.from({ length: 10 }, (_, j) => String(j).padStart(84, 'k'));
    const { r, ms } = timed(JSON.stringify({ ...head, accounts: chainOf(keys, leavesOf(4000)) }));
    expect(['accounts', ...keys, 'l0']).toHaveLength(SETTINGS_DOC_MAX_DEPTH);
    walkedAll(r, 4000);
    expect(ms).toBeLessThan(2000);
  });
  it('(e) dotted keys at the key-length cap under a deep chain, over 4000 leaves, is walked in under 2 s', () => {
    const dotted = Array.from({ length: 3 }, (_, j) => ['x', 'y', 'z'].map((c) => c.repeat(60)).concat(String(j).padStart(73, 'w')).join('.'));
    expect(dotted.map((k) => k.length)).toEqual([256, 256, 256]);
    const keys = [...Array.from({ length: 7 }, (_, j) => `s${j}`), ...dotted];
    const { r, ms } = timed(JSON.stringify({ ...head, accounts: chainOf(keys, leavesOf(4000)) }));
    walkedAll(r, 4000);
    expect(ms).toBeLessThan(2000);
  });

  // F1 point 4: the scan still finds a secret that spans dotted segments, at the tip and after the change.
  it('a JWT split across two keys is refused secret-shape, either way it is split, and changesOf returns no path carrying it', () => {
    const [a, b, c] = JWT_PARTS;
    for (const keys of [[`${a}.${b}`, c], [a, `${b}.${c}`]]) {
      const paste = { version: 1 as const, revision: 'c41f9a07', accounts: chainOf(keys, { pool: 'pool-b' }) as Record<string, unknown> };
      const r = checkDocumentText(text(paste));
      expect(r.ok, keys.join(' | ')).toBe(false);
      if (r.ok) return;
      expect(r.problems.map((p) => p.word), keys.join(' | ')).toEqual(['secret-shape']);
      expect(JSON.stringify(r), keys.join(' | ')).not.toContain('fixtureB1');
      expect(JSON.stringify(changesOf(live(), paste)), keys.join(' | ')).not.toContain('fixtureB1');
    }
  });

  // F4: a copy of a repeated key that JSON.parse dropped is held to the caps too, and nothing recurses through it.
  it('F4: a deep copy of a repeated key answers too-large, never a thrown RangeError', () => {
    const t = `{"version":1,"revision":"abcdef01","zz":${'['.repeat(20_000)}${']'.repeat(20_000)},"zz":1}`;
    const check = (): ReturnType<typeof checkDocumentText> => checkDocumentText(t);
    expect(check).not.toThrow();
    expect(words(check())).toEqual([[Array.from({ length: SETTINGS_DOC_MAX_DEPTH }, (_, k) => (k === 0 ? 'zz' : '0')).join('.'), 'too-large']]);
  });
  it('F4: a dropped copy within the caps is read past, and the problem is placed at the copy JSON.parse kept', () => {
    const t = '{\n  "version": 1,\n  "revision": "c41f9a07",\n  "zz": [[[[1]]]],\n  "zz": 1\n}';
    expect(checkDocumentText(t)).toEqual({ ok: false, problems: [{ path: 'zz', word: 'unknown-key', at: { line: 5, column: 3 } }] });
  });
});

// Review 6018: every text the masker reads is bounded first (F1). A string holds at most `SETTINGS_DOC_MAX_STRING_CHARS`
// characters, and a key or a string at most `SETTINGS_DOC_MAX_WHITESPACE_RUN` whitespace characters in a row, both counted
// once its escapes are read; past either the check refuses `too-large`, naming the object that holds it, before any masker
// call. The shapes are `settingsDocShapes.ts`'s; the per-call pin and the scaling arms are `settings-doc-scaling.test.ts`'s.
describe('S2: the fix round of review 6018 on the paste check', () => {
  const L = SETTINGS_DOC_MAX_STRING_CHARS;
  const R = SETTINGS_DOC_MAX_WHITESPACE_RUN;
  const head = { version: 1, revision: 'abcdef12' };
  type Checked = ReturnType<typeof checkDocumentText>;
  const words = (r: Checked): unknown => (r.ok ? 'ok' : r.problems.map((p) => [p.path, p.word]));
  const refused = (r: Checked): boolean => !r.ok && r.problems.some((p) => p.word === 'too-large');
  /** The check's answer and its fastest time of three runs. */
  const timed = (t: string): { r: Checked; ms: number } => {
    let ms = Infinity;
    let r = checkDocumentText(t);
    for (let k = 0; k < 3; k++) {
      const started = performance.now();
      r = checkDocumentText(t);
      ms = Math.min(ms, performance.now() - started);
    }
    return { r, ms };
  };
  /** The longest run of whitespace in `s`, by the masker's class. */
  const longestRun = (s: string): number => {
    let run = 0;
    let most = 0;
    for (const c of s) { run = /\s/.test(c) ? run + 1 : 0; most = Math.max(most, run); }
    return most;
  };
  /** A walk that named a hundred problems, each `word`, and counted more. */
  const allOf = (word: string) => (r: Checked): void => {
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems).toHaveLength(SETTINGS_DOC_MAX_PROBLEMS);
    expect(new Set(r.problems.map((p) => p.word))).toEqual(new Set([word]));
    expect(r.more ?? 0).toBeGreaterThan(0);
  };

  // F1 point 3: the string cap passes at the cap and refuses one over, wherever a string stands.
  const PLACES: readonly (readonly [string, (s: string) => unknown, string])[] = [
    ['the revision', (s) => ({ version: 1, revision: s }), ''],
    ['a change\'s path', (s) => ({ version: 1, changes: [{ path: s, from: null, to: null }] }), 'changes.0'],
    ['a change\'s from', (s) => ({ version: 1, changes: [{ path: 'fleet.update.channel', from: s, to: 'stable' }] }), 'changes.0'],
    ['a change\'s to', (s) => ({ version: 1, changes: [{ path: 'fleet.update.channel', from: null, to: s }] }), 'changes.0'],
    ['an array\'s element', (s) => ({ ...head, fleet: { zz: ['a', s] } }), 'fleet.zz'],
    ['a leaf under an unknown key', (s) => ({ ...head, fleet: { zz: s } }), 'fleet'],
    ['a leaf under the test box pointer', (s) => ({ ...head, integrations: { testBox: { doItThere: s } } }), 'integrations.testBox'],
    ['a retiring hand file', (s) => ({ ...head, retiring: { handFiles: { projectOrigins: s } } }), 'retiring.handFiles'],
  ];
  it.each(PLACES)('a string at the string cap is read in %s, and one a character longer is refused too-large, naming its holder', (_where, doc, holder) => {
    expect(refused(checkDocumentText(JSON.stringify(doc('a'.repeat(L)))))).toBe(false);
    expect(words(checkDocumentText(JSON.stringify(doc('a'.repeat(L + 1)))))).toEqual([[holder, 'too-large']]);
  });
  it('a string is measured once its escapes are read: the string cap of escaped letters is read, and one more is refused', () => {
    const t = (n: number): string => `{"version":1,"revision":"abcdef12","fleet":{"zz":"${'\\u0061'.repeat(n)}"}}`;
    expect(t(L).length).toBeGreaterThan(6 * L);
    expect(words(checkDocumentText(t(L)))).toEqual([['fleet.zz', 'unknown-key']]);
    expect(words(checkDocumentText(t(L + 1)))).toEqual([['fleet', 'too-large']]);
  });

  it('a key or a string holding the run cap of whitespace is read, and one holding one more is refused too-large, naming its holder', () => {
    const run = (n: number): string => `a${' '.repeat(n)}b`;
    expect(words(checkDocumentText(JSON.stringify({ ...head, fleet: { [run(R)]: 0 } })))).toEqual([[`fleet.${run(R)}`, 'unknown-key']]);
    expect(words(checkDocumentText(JSON.stringify({ ...head, fleet: { [run(R + 1)]: 0 } })))).toEqual([['fleet', 'too-large']]);
    expect(words(checkDocumentText(JSON.stringify({ ...head, fleet: { zz: run(R) } })))).toEqual([['fleet.zz', 'unknown-key']]);
    expect(words(checkDocumentText(JSON.stringify({ ...head, fleet: { zz: run(R + 1) } })))).toEqual([['fleet', 'too-large']]);
    // A top-level key names the document; a change's path names its line.
    expect(words(checkDocumentText(JSON.stringify({ ...head, [run(R + 1)]: 0 })))).toEqual([['', 'too-large']]);
    expect(words(checkDocumentText(JSON.stringify({ version: 1, changes: [{ path: `fleet.${run(R + 1)}`, from: null, to: null }] }))))
      .toEqual([['changes.0', 'too-large']]);
  });
  it('the run is counted in the masker\'s own whitespace class, every character of it, escapes read; a character outside it ends the run', () => {
    const CLASS = ' \t\n\v\f\r       　﻿';
    for (const c of CLASS) expect(/\s/.test(c), JSON.stringify(c)).toBe(true);
    const mixed = (n: number): string => Array.from({ length: n }, (_, k) => CLASS[k % CLASS.length]).join('');
    expect(words(checkDocumentText(JSON.stringify({ ...head, fleet: { zz: `a${mixed(R)}b` } })))).toEqual([['fleet.zz', 'unknown-key']]);
    expect(words(checkDocumentText(JSON.stringify({ ...head, fleet: { zz: `a${mixed(R + 1)}b` } })))).toEqual([['fleet', 'too-large']]);
    // A zero-width space is outside the class: two runs at the cap either side of one are read.
    expect(/\s/.test('​')).toBe(false);
    const split = `a${' '.repeat(R)}​${' '.repeat(R)}b`;
    expect(words(checkDocumentText(JSON.stringify({ ...head, fleet: { zz: split } })))).toEqual([['fleet.zz', 'unknown-key']]);
    // Escaped spaces are spaces.
    expect(words(checkDocumentText(`{"version":1,"revision":"abcdef12","fleet":{"zz":"a${'\\u0020'.repeat(R + 1)}b"}}`)))
      .toEqual([['fleet', 'too-large']]);
  });

  it('one hostile string of 250 000 characters, its runs at the cap or one run, is refused too-large in a few milliseconds', () => {
    for (const t of [oneString(250_000), oneString(250_000, 250_000)]) {
      const { r, ms } = timed(t);
      expect(words(r)).toEqual([['fleet', 'too-large']]);
      expect(ms).toBeLessThan(100);
    }
  });

  // F1 point 3, and the ruling's second condition: each shape at the size cap, every key and string the longest it may be
  // and every run at the cap, checks in well under 2 s, and the same shape with longer runs is refused at once. Measured at
  // this round's writing on the test box, the fastest of three: B 21 ms, K 52 ms, C 286 ms, D2 48 ms, E 374 ms, P 84 ms.
  const AT_CAP: readonly (readonly [string, () => string, (r: Checked) => void, () => string, string])[] = [
    ['B: strings at the string cap, packed', () => packedStrings(L), (r) => expect(words(r)).toEqual([['fleet.zz', 'unknown-key']]),
      () => packedStrings(L, R + 1), 'fleet.zz'],
    ['K: keys at the key cap, packed', () => packedKeys(SETTINGS_DOC_MAX_KEY_CHARS), allOf('unknown-key'),
      () => packedKeys(SETTINGS_DOC_MAX_KEY_CHARS, R + 1), 'fleet'],
    ['C: four ancestors of 250 characters over leaves to the key cap', () => shapeC(), allOf('unknown-key'), () => shapeC(240), 'fleet'],
    ['D2: unknown change paths at the path cap, packed', () => shapeD2(), allOf('unknown-key'), () => shapeD2(1000), 'changes.0'],
    ['E: one change, its path at the path cap, keys below its from to the key cap', () => shapeE(),
      (r) => expect(r.ok).toBe(true), () => shapeE(240), 'changes.0'],
    ['P: a hundred problems, each a joined path near twice the path cap', () => shapeP(), allOf('secret-shape'), () => shapeP(240), 'changes.0'],
  ];
  it.each(AT_CAP)('%s: at the size cap it checks in under 2 s, and with longer runs it is refused too-large at once', (name, atCap, answer, longer, holder) => {
    const t = atCap();
    expect(t.length).toBeGreaterThan(0.9 * SETTINGS_DOC_MAX_CHARS);
    expect(t.length).toBeLessThanOrEqual(SETTINGS_DOC_MAX_CHARS);
    const { r, ms } = timed(t);
    console.info(`settings check at the size cap, ${name}: ${ms.toFixed(0)} ms`);
    answer(r);
    expect(ms).toBeLessThan(2000);
    const over = timed(longer());
    expect(words(over.r)).toEqual([[holder, 'too-large']]);
    expect(over.ms).toBeLessThan(100);
  });

  // The ruling's third condition, and F1 point 2: both caps are derived from the legitimate side too.
  it('the string cap is longer than any string a catalogue row admits or defaults to, and no admitted value or default holds a run past the run cap', () => {
    const space = `a${' '.repeat(R + 1)}a`;
    /** The longest string a row's value kind admits, read off its own check: it fits at that length and not one over. */
    const admits = (e: SettingEntry): number | 'unbounded' => {
      const v = e.value;
      switch (v.kind) {
        case 'text':
          expect(valueFits(e, 'a'.repeat(v.max)) && !valueFits(e, 'a'.repeat(v.max + 1)), e.path).toBe(true);
          expect(valueFits(e, `a${' '.repeat(R)}a`) && !valueFits(e, space), e.path).toBe(true);
          return v.max;
        case 'choice': case 'box-choice': case 'switch-choice': {
          const all = wordsOf(e) ?? [];
          for (const w of all) {
            expect(valueFits(e, w), e.path).toBe(true);
            expect(/\s/.test(w), e.path).toBe(false);
          }
          return Math.max(0, ...all.map((w) => w.length));
        }
        case 'pool':
          expect(valueFits(e, 'a'.repeat(32)) && !valueFits(e, 'a'.repeat(33)) && !valueFits(e, 'a b'), e.path).toBe(true);
          return 32;
        case 'pools':
          expect(valueFits(e, ['a'.repeat(32)]) && !valueFits(e, ['a'.repeat(33)]) && !valueFits(e, ['a b']), e.path).toBe(true);
          return 32;
        case 'size':
          expect(valueFits(e, `${'1'.repeat(32)}G`) && !valueFits(e, `${'1'.repeat(33)}G`) && !valueFits(e, '1 G'), e.path).toBe(true);
          return 33;
        case 'backstop':
          expect(valueFits(e, { hour: 1, zone: 'a'.repeat(64) }) && !valueFits(e, { hour: 1, zone: 'a'.repeat(65) })
            && !valueFits(e, { hour: 1, zone: 'a b' }), e.path).toBe(true);
          return 64;
        case 'release-tag':
          // No length bound of its own: a tag longer than the string cap fits the kind, and the string cap refuses it in a paste.
          expect(valueFits(e, `v1.0.${'9'.repeat(L)}`) && !valueFits(e, 'v1. 0.0'), e.path).toBe(true);
          return 'unbounded';
        case 'elsewhere':
          expect(valueFits(e, space), e.path).toBe(true);   // anything: Apply ignores it, and Export writes the pointer's place
          return 'unbounded';
        default:
          expect(valueFits(e, 'a'), e.path).toBe(false);    // a number, a boolean or a status: no string at all
          return 0;
      }
    };
    const bounds = SETTINGS_CATALOGUE.map((e) => [e, admits(e)] as const);
    const bounded = bounds.flatMap(([, b]) => (b === 'unbounded' ? [] : [b]));
    expect(Math.max(...bounded)).toBe(480);
    expect(Math.max(...bounded)).toBeLessThan(L);
    // The rows whose value has no length bound, which the plan names: a release tag, and the test box pointer.
    expect([...new Set(bounds.filter(([, b]) => b === 'unbounded').map(([e]) => e.value.kind))].sort()).toEqual(['elsewhere', 'release-tag']);
    // Every literal default.
    const defaults = SETTINGS_CATALOGUE.flatMap((e) => {
      if (e.default.kind !== 'value') return [];
      const d = e.default.value;
      if (typeof d === 'string') return [d];
      return d !== null && typeof d === 'object' ? Object.values(d).filter((x): x is string => typeof x === 'string') : [];
    });
    expect(defaults.length).toBeGreaterThan(0);
    for (const d of defaults) {
      expect(d.length).toBeLessThan(L);
      expect(longestRun(d)).toBeLessThanOrEqual(R);
    }
  });
  it('what Export emits is never refused by either cap: a text read at its longest, runs at the cap, round-trips, and one read with a longer run is spelled unreadable', () => {
    const textOf = (n: number, run: number): string => {
      let s = '';
      while (s.length < n) s += `a${' '.repeat(run)}`;
      return `${s.slice(0, n - 1)}b`;
    };
    const base = example1();
    const rows = base.rows.map((row) => {
      const e = entryFor(row.keys.join('.'));
      return e !== null && e.value.kind === 'text' ? reading([...row.keys], textOf(e.value.max, R)) : row;
    });
    // The release mirror is an origin key, a text of up to 480 characters: one read at its longest, one with a longer run.
    rows.push(reading(['boxes', 'node-2', 'releaseMirror'], textOf(480, R)), reading(['boxes', 'node-1', 'releaseMirror'], textOf(480, R + 1)));
    const doc = composeDocument({ rows, unlisted: base.unlisted });
    const texts: string[] = [];
    const collect = (v: unknown): void => {
      if (typeof v === 'string') texts.push(v);
      else if (Array.isArray(v)) v.forEach(collect);
      else if (v !== null && typeof v === 'object') for (const [k, x] of Object.entries(v)) { texts.push(k); collect(x); }
    };
    collect(doc);
    expect(Math.max(...texts.map((t) => t.length))).toBe(480);
    expect(texts.filter((t) => longestRun(t) > R)).toEqual([]);
    const boxes = doc.boxes as Record<string, Record<string, unknown>>;
    expect(longestRun(boxes['node-2']!['releaseMirror'] as string)).toBe(R);
    expect(boxes['node-1']!['releaseMirror']).toEqual(UNREADABLE);
    expect((doc.measured as Record<string, unknown>)['unreadable']).toContain('boxes.node-1.releaseMirror');
    expect(checkDocumentText(JSON.stringify(doc, null, 2), doc).ok).toBe(true);
  });
});
