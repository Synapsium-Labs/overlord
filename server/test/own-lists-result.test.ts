// The own-lists recipe's result, its words and its one reader (own lists W1b, spec 2026-12-14 §4.2/§4.3): one good result
// of each word reads back equal, and one case per refusal the reader holds.
import { describe, expect, it } from 'vitest';
import { FLEET_ROLES, FLEET_ROLE_NAMES } from '../../shared/fleetRoles.js';
import { START_LOADS_MAX_LIST } from '../../shared/overlord-sandbox.js';
import {
  OWN_LISTS_CHECKS, OWN_LISTS_CHECK_MAP, OWN_LISTS_NAME_MAX, OWN_LISTS_ROLES, OWN_LISTS_VERSION_SHAPE, OWN_LISTS_WORDS,
  OWN_LISTS_WORD_MAP, compareCodePoints, isOwnListsRole, isPluginShapedName, ownListsListSendable, ownListsRecipeVersion,
  ownListsRecipeVersionOf, ownListsVersionParts, readOwnListsCaptureResult,
  type OwnListsCaptureResult, type OwnListsEvidence, type OwnListsVersionParts, type OwnListsWord,
} from '../../shared/ownListsResult.js';
import {
  OWN_LISTS_ADDED_NAMES, OWN_LISTS_AFTER_EXIT_ENTRIES, OWN_LISTS_CONFIG_FILE, OWN_LISTS_MANAGED_PATHS, OWN_LISTS_PARENT_SOURCES,
  OWN_LISTS_SWITCHES, OWN_LISTS_TMUX_MARKERS, ownListsArgvFingerprint, ownListsArgvFingerprintOf,
} from '../../shared/ownListsLaunch.js';
import { ownListsOfTranscript } from '../../shared/ownListsTranscript.js';
import { EDITED_TRANSCRIPTS } from './ownListsTranscriptCases.js';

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

describe('the code-point order has one owner (F1)', () => {
  it('compareCodePoints orders above the BMP after U+E000..U+FFFF, which the default sort does not', () => {
    expect(['\u{1F600}a', '\u{E000}a'].sort()).toEqual(['\u{1F600}a', '\u{E000}a']);
    expect(compareCodePoints('\u{E000}a', '\u{1F600}a')).toBeLessThan(0);
    expect(compareCodePoints('\u{1F600}a', '\u{E000}a')).toBeGreaterThan(0);
    expect(compareCodePoints('a', 'a')).toBe(0);
    expect(compareCodePoints('a', 'ab')).toBeLessThan(0);
    expect(compareCodePoints('b', 'ab')).toBeGreaterThan(0);
  });
  it('a list the transcript reader returns reads back through the result reader', () => {
    const t = ownListsOfTranscript(EDITED_TRANSCRIPTS.find((e) => e.name === 'skill names across the BMP and the astral plane')!.text);
    expect(t.skills).toEqual(['a', '\u{E000}a', '\u{1F600}a']);
    const got = read(wire({ ...listed(), skills: t.skills }));
    expect(got).not.toBeNull();
    expect(got!.skills).toEqual(t.skills);
  });
  it('the reader refuses the UTF-16 order of the same two names', () => {
    expect(read(wire({ ...listed(), skills: ['\u{1F600}a', '\u{E000}a'] }))).toBeNull();
  });
});

describe('ownListsListSendable: the reader\'s own rule over a candidate list', () => {
  it('a sorted, in-cap list of good names is sendable', () => {
    expect(ownListsListSendable(['alpha', 'beta'])).toBe(true);
    expect(ownListsListSendable([])).toBe(true);
    expect(ownListsListSendable(['\u{E000}a', '\u{1F600}a'])).toBe(true);
  });
  it('a 129-character name, a control character, an empty name or too many names is not', () => {
    expect(ownListsListSendable(['x'.repeat(OWN_LISTS_NAME_MAX)])).toBe(true);
    expect(ownListsListSendable(['x'.repeat(OWN_LISTS_NAME_MAX + 1)])).toBe(false);
    expect(ownListsListSendable(['a\u0001b'])).toBe(false);
    expect(ownListsListSendable([''])).toBe(false);
    expect(ownListsListSendable(Array.from({ length: START_LOADS_MAX_LIST + 1 }, (_, i) => `n${String(i).padStart(4, '0')}`))).toBe(false);
  });
  it('an unsorted or duplicated list is not', () => {
    expect(ownListsListSendable(['b', 'a'])).toBe(false);
    expect(ownListsListSendable(['a', 'a'])).toBe(false);
  });
  it('agrees with the reader: a list is sendable exactly when a listed result carrying it reads', () => {
    const lists: unknown[][] = [
      ['alpha'], ['x'.repeat(129)], ['a\u0001b'], [''], ['b', 'a'], ['a', 'a'], ['\u{1F600}a', '\u{E000}a'], ['\u{E000}a', '\u{1F600}a'],
      ['x'.repeat(128)], ['a\u007fb'],
    ];
    for (const l of lists) {
      expect(ownListsListSendable(l as string[]), JSON.stringify(l)).toBe(read(wire({ ...listed(), skills: l })) !== null);
    }
  });
});

describe('the recipe version', () => {
  it('is sixteen lowercase hex characters, and the const is the function over its own parts', () => {
    expect(OWN_LISTS_VERSION_SHAPE.test(ownListsRecipeVersion)).toBe(true);
    expect(ownListsRecipeVersionOf()).toBe(ownListsRecipeVersion);
  });
  it('is stable across two calls', () => {
    expect(ownListsRecipeVersionOf()).toBe(ownListsRecipeVersionOf());
    expect(ownListsRecipeVersionOf(ownListsVersionParts())).toBe(ownListsRecipeVersion);
  });
  it('covers the checks, the additions, the markers, the named places and the argv rule: any one input changes it', () => {
    const base = ownListsVersionParts();
    const variants: Record<keyof OwnListsVersionParts, OwnListsVersionParts[keyof OwnListsVersionParts]> = {
      checks: [...base.checks, 'extra-check'],
      switches: [...base.switches, ['X', '1']],
      addedNames: [...base.addedNames, 'EXTRA'],
      tmuxMarkers: [...base.tmuxMarkers, 'EXTRA'],
      managedPaths: [...base.managedPaths, '/etc/extra'],
      parentSources: [...base.parentSources, 'EXTRA.md'],
      configFile: `${base.configFile}.x`,
      afterExitEntries: [...base.afterExitEntries, 'extra'],
      argv: ownListsArgvFingerprintOf(() => null),
    };
    expect(Object.keys(variants).sort()).toEqual(Object.keys(base).sort());
    const seen = new Set<string>([ownListsRecipeVersion]);
    for (const k of Object.keys(variants) as (keyof OwnListsVersionParts)[]) {
      const v = ownListsRecipeVersionOf({ ...base, [k]: variants[k] } as OwnListsVersionParts);
      expect(v, k).not.toBe(ownListsRecipeVersion);
      expect(OWN_LISTS_VERSION_SHAPE.test(v), k).toBe(true);
      seen.add(v);
    }
    expect(seen.size).toBe(Object.keys(variants).length + 1);
  });
  it('the parts are the named tables, not copies', () => {
    const p = ownListsVersionParts();
    expect(p.checks).toEqual(OWN_LISTS_CHECKS);
    expect(p.switches).toEqual(OWN_LISTS_SWITCHES);
    expect(p.addedNames).toEqual(OWN_LISTS_ADDED_NAMES);
    expect(p.tmuxMarkers).toEqual(OWN_LISTS_TMUX_MARKERS);
    expect(p.managedPaths).toEqual(OWN_LISTS_MANAGED_PATHS);
    expect(p.parentSources).toEqual(OWN_LISTS_PARENT_SOURCES);
    expect(p.configFile).toBe(OWN_LISTS_CONFIG_FILE);
    expect(p.afterExitEntries).toEqual(OWN_LISTS_AFTER_EXIT_ENTRIES);
    expect(p.argv).toBe(ownListsArgvFingerprint());
  });
});
