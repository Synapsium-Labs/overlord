// The own-lists recipe's result, its words and its one reader (own lists W1b, spec 2026-12-14 §4.2/§4.3): one good result
// of each word reads back equal, and one case per refusal the reader holds.
import { describe, expect, it } from 'vitest';
import { FLEET_ROLES, FLEET_ROLE_NAMES } from '../../shared/fleetRoles.js';
import { START_LOADS_MAX_LIST } from '../../shared/overlord-sandbox.js';
import {
  OWN_LISTS_CHECKS, OWN_LISTS_CHECK_MAP, OWN_LISTS_NAME_MAX, OWN_LISTS_ROLES, OWN_LISTS_VERSION_SHAPE, OWN_LISTS_WORDS,
  OWN_LISTS_WORD_MAP, isOwnListsRole, isPluginShapedName, readOwnListsCaptureResult,
  type OwnListsCaptureResult, type OwnListsEvidence, type OwnListsWord,
} from '../../shared/ownListsResult.js';

const BUILD = '2.1.320';
const ROLE = 'overlord';
const DIGEST = 'a'.repeat(64);
const VERSION = '0123456789abcdef';

const cleanEvidence = (): OwnListsEvidence[] => OWN_LISTS_CHECKS.map((check) => ({ check, clean: true, detail: null }));
const listed = (): OwnListsCaptureResult => ({
  recipe: 'own-lists', version: VERSION, build: BUILD, role: ROLE, digest: DIGEST, word: 'listed',
  skills: ['alpha', 'beta'], agents: ['agent-a'], builtInTypes: ['Explore', 'general-purpose'],
  evidence: cleanEvidence(), detail: null,
});
const noNames = (word: OwnListsWord, evidence: OwnListsEvidence[], detail: string | null): OwnListsCaptureResult => ({
  recipe: 'own-lists', version: VERSION, build: BUILD, role: ROLE, digest: DIGEST, word,
  skills: null, agents: null, builtInTypes: null, evidence, detail,
});
const unclean = (): OwnListsCaptureResult =>
  noNames('unclean', cleanEvidence().map((e, i) => (i === 1 ? { ...e, clean: false, detail: 'a settings file names a key' } : e)), null);
const pluginName = (): OwnListsCaptureResult => noNames('plugin-name', cleanEvidence(), 'a plugin-shaped name was listed');
const unmeasured = (): OwnListsCaptureResult => noNames('unmeasured', [], 'the transcript could not be read');

const read = (raw: unknown, build = BUILD, role = ROLE): OwnListsCaptureResult | null => readOwnListsCaptureResult(raw, build, role);
const wire = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
const withField = (base: OwnListsCaptureResult, k: string, v: unknown): unknown => ({ ...base, [k]: v });
const without = (base: OwnListsCaptureResult, k: string): unknown => { const o: Record<string, unknown> = { ...base }; delete o[k]; return o; };

describe('the vocabulary', () => {
  it('the roles are the fleet roles with a launch surface, derived from the table', () => {
    const derived = FLEET_ROLE_NAMES.filter((r) => FLEET_ROLES[r].launchProfile.surface !== null);
    expect([...OWN_LISTS_ROLES]).toEqual(derived);
    expect([...OWN_LISTS_ROLES].sort()).toEqual(['overlord', 'researcher']);
    for (const r of OWN_LISTS_ROLES) { expect(FLEET_ROLES[r].launchProfile.surface).not.toBeNull(); expect(isOwnListsRole(r)).toBe(true); }
    expect(isOwnListsRole('worker')).toBe(false);
    expect(isOwnListsRole(7)).toBe(false);
  });
  it('the words and the checks derive from their maps, in order', () => {
    expect(OWN_LISTS_WORDS).toEqual(['listed', 'unclean', 'plugin-name', 'unmeasured']);
    expect(OWN_LISTS_WORDS).toEqual(Object.keys(OWN_LISTS_WORD_MAP));
    expect(OWN_LISTS_CHECKS).toEqual(['home-empty', 'config-only', 'work-folder', 'parents', 'managed-settings', 'process-env', 'process-argv', 'config-after-exit']);
    expect(OWN_LISTS_CHECKS).toEqual(Object.keys(OWN_LISTS_CHECK_MAP));
  });
  it('the version shape is sixteen lowercase hex characters', () => {
    expect(OWN_LISTS_VERSION_SHAPE.test(VERSION)).toBe(true);
    expect(OWN_LISTS_VERSION_SHAPE.test('0123456789ABCDEF')).toBe(false);
    expect(OWN_LISTS_VERSION_SHAPE.test('0123456789abcde')).toBe(false);
  });
  it('a colon is the plugin rule, and only a colon', () => {
    expect(isPluginShapedName('rig-plugin:w0-plugin-cmd')).toBe(true);
    expect(isPluginShapedName(':x')).toBe(true);
    expect(isPluginShapedName('plain-skill')).toBe(false);
  });
});

describe('a good result of each word reads back equal, as a fresh object', () => {
  for (const [name, make] of [['listed', listed], ['unclean', unclean], ['plugin-name', pluginName], ['unmeasured', unmeasured]] as const) {
    it(name, () => {
      const good = make();
      const got = read(wire(good));
      expect(got).toEqual(good);
    });
  }
  it('copies the arrays, never returns the raw input', () => {
    const raw = wire(listed()) as OwnListsCaptureResult;
    const got = read(raw)!;
    expect(got).not.toBe(raw);
    expect(got.skills).not.toBe(raw.skills);
    expect(got.evidence).not.toBe(raw.evidence);
  });
  it('an empty list is a list (listed with nothing loaded)', () => {
    expect(read(wire({ ...listed(), skills: [], agents: [], builtInTypes: [] }))).not.toBeNull();
  });
  it('a list at the cap reads; one over it does not', () => {
    const names = (n: number): string[] => Array.from({ length: n }, (_, i) => `n${String(i).padStart(4, '0')}`);
    expect(read(wire({ ...listed(), skills: names(START_LOADS_MAX_LIST) }))).not.toBeNull();
    expect(read(wire({ ...listed(), skills: names(START_LOADS_MAX_LIST + 1) }))).toBeNull();
  });
  it('a name at the length bound reads; one over it does not', () => {
    expect(read(wire({ ...listed(), skills: ['x'.repeat(OWN_LISTS_NAME_MAX)] }))).not.toBeNull();
    expect(read(wire({ ...listed(), skills: ['x'.repeat(OWN_LISTS_NAME_MAX + 1)] }))).toBeNull();
  });
  it('the second surfaced role reads for its own role argument', () => {
    expect(read(wire({ ...listed(), role: 'researcher' }), BUILD, 'researcher')).not.toBeNull();
  });
});

describe('refusals', () => {
  it('not an object', () => {
    for (const v of [null, undefined, 'x', 3, [], [listed()]]) expect(read(v)).toBeNull();
  });
  it('wrong recipe', () => { expect(read(withField(listed(), 'recipe', 'delivery'))).toBeNull(); });
  it('bad version shape', () => {
    for (const v of ['0123456789ABCDEF', '0123456789abcde', '0123456789abcdef0', 12, null]) expect(read(withField(listed(), 'version', v))).toBeNull();
  });
  it('another build', () => { expect(read(wire(listed()), '2.1.321')).toBeNull(); });
  it('another role than the one asked', () => { expect(read(wire(listed()), BUILD, 'researcher')).toBeNull(); });
  it('a role with no launch surface, even when echoed and asked', () => {
    expect(read(withField(listed(), 'role', 'worker'), BUILD, 'worker')).toBeNull();
  });
  it('bad digest', () => {
    for (const v of ['A'.repeat(64), 'a'.repeat(63), 'a'.repeat(65), 'g'.repeat(64), null]) expect(read(withField(listed(), 'digest', v))).toBeNull();
  });
  it('unknown word', () => { expect(read(withField(listed(), 'word', 'fine'))).toBeNull(); });
  it('an extra key', () => { expect(read(withField(listed(), 'extra', 1))).toBeNull(); });
  it('a missing key', () => {
    for (const k of Object.keys(listed())) expect(read(without(listed(), k))).toBeNull();
  });
  it('an extra key or a missing key on an evidence entry', () => {
    const ev = cleanEvidence();
    expect(read({ ...listed(), evidence: ev.map((e, i) => (i === 0 ? { ...e, more: 1 } : e)) })).toBeNull();
    expect(read({ ...listed(), evidence: ev.map((e, i) => (i === 0 ? { check: e.check, clean: e.clean } : e)) })).toBeNull();
  });
  it('an evidence entry with an unknown check, a non-boolean clean or a bad detail', () => {
    const ev = cleanEvidence();
    expect(read({ ...listed(), evidence: ev.map((e, i) => (i === 0 ? { ...e, check: 'other' } : e)) })).toBeNull();
    expect(read({ ...listed(), evidence: ev.map((e, i) => (i === 0 ? { ...e, clean: 'yes' } : e)) })).toBeNull();
    expect(read({ ...listed(), evidence: ev.map((e, i) => (i === 0 ? { ...e, detail: '' } : e)) })).toBeNull();
    expect(read({ ...listed(), evidence: ev.map((e, i) => (i === 0 ? { ...e, detail: 'x'.repeat(513) } : e)) })).toBeNull();
    expect(read({ ...listed(), evidence: ev.map((e, i) => (i === 0 ? { ...e, detail: 'a\nb' } : e)) })).toBeNull();
    expect(read({ ...listed(), evidence: 'none' })).toBeNull();
    expect(read({ ...listed(), evidence: [...ev.slice(1), 5] })).toBeNull();
  });
  it('an evidence detail at 512 characters reads', () => {
    const ev = cleanEvidence().map((e, i) => (i === 0 ? { ...e, detail: 'x'.repeat(512) } : e));
    expect(read({ ...listed(), evidence: ev })).not.toBeNull();
  });
  it('a duplicated check', () => {
    const ev = cleanEvidence();
    expect(read({ ...unmeasured(), evidence: [ev[0], ev[0]] })).toBeNull();
    expect(read({ ...listed(), evidence: [...ev, ev[0]] })).toBeNull();
  });
  it('a missing check on listed, plugin-name', () => {
    expect(read({ ...listed(), evidence: cleanEvidence().slice(1) })).toBeNull();
    expect(read({ ...pluginName(), evidence: cleanEvidence().slice(1) })).toBeNull();
  });
  it('an unclean evidence on listed or plugin-name', () => {
    const dirty = cleanEvidence().map((e, i) => (i === 2 ? { ...e, clean: false } : e));
    expect(read({ ...listed(), evidence: dirty })).toBeNull();
    expect(read({ ...pluginName(), evidence: dirty })).toBeNull();
  });
  it('a plugin-shaped skill on listed', () => {
    expect(read({ ...listed(), skills: ['alpha', 'rig-plugin:w0-plugin-cmd'] })).toBeNull();
  });
  it('a colon in an agent or a built-in type is not the skill rule', () => {
    expect(read({ ...listed(), agents: ['ns:agent'] })).not.toBeNull();
  });
  it('an unsorted list, on each of the three', () => {
    expect(read({ ...listed(), skills: ['beta', 'alpha'] })).toBeNull();
    expect(read({ ...listed(), agents: ['b', 'a'] })).toBeNull();
    expect(read({ ...listed(), builtInTypes: ['b', 'a'] })).toBeNull();
  });
  it('a duplicate name', () => {
    expect(read({ ...listed(), skills: ['alpha', 'alpha'] })).toBeNull();
    expect(read({ ...listed(), agents: ['a', 'a'] })).toBeNull();
  });
  it('an empty, non-string or over-long name', () => {
    expect(read({ ...listed(), skills: [''] })).toBeNull();
    expect(read({ ...listed(), skills: [4] })).toBeNull();
    expect(read({ ...listed(), builtInTypes: ['x'.repeat(OWN_LISTS_NAME_MAX + 1)] })).toBeNull();
  });
  it('a control character in a name', () => {
    for (const c of ['\u0000', '\u001f', '\u007f', '\n']) expect(read({ ...listed(), skills: [`a${c}b`] })).toBeNull();
  });
  it('a list that is not an array, or null on listed', () => {
    expect(read({ ...listed(), skills: null })).toBeNull();
    expect(read({ ...listed(), agents: 'a' })).toBeNull();
    expect(read({ ...listed(), builtInTypes: null })).toBeNull();
  });
  it('lists present on unclean, plugin-name or unmeasured', () => {
    for (const make of [unclean, pluginName, unmeasured]) {
      for (const k of ['skills', 'agents', 'builtInTypes']) expect(read({ ...make(), [k]: [] })).toBeNull();
    }
  });
  it('unclean with every check clean', () => {
    expect(read({ ...unclean(), evidence: cleanEvidence() })).toBeNull();
    expect(read({ ...unclean(), evidence: [] })).toBeNull();
  });
  it('a detail on listed', () => { expect(read({ ...listed(), detail: 'something' })).toBeNull(); });
  it('a bad detail on any word', () => {
    for (const d of ['', 'x'.repeat(513), 'a\nb', 'a\u007fb', 3]) expect(read({ ...unmeasured(), detail: d })).toBeNull();
  });
});
