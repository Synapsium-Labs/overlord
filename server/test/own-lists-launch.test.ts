// The own-lists launch renderer and argv grammar (Overlord own lists W1c, task 1; `shared/ownListsLaunch.ts`). Every shape
// rule of `renderLaunchRow` has a case that is red when its check is removed, the merge has its three behaviours pinned, and
// every argv rule has a refusal case plus a fingerprint case. The jq twin is held by `own-lists-render-parity.test.ts`.
import { describe, expect, it } from 'vitest';
import {
  OWN_LISTS_ADDED_NAMES, OWN_LISTS_AFTER_EXIT_ENTRIES, OWN_LISTS_CONFIG_FILE, OWN_LISTS_MANAGED_PATHS, OWN_LISTS_PARENT_SOURCES,
  OWN_LISTS_ARGV_GRAMMAR, OWN_LISTS_SWITCHES, OWN_LISTS_TMUX_MARKERS, ccdFlagLine, ownListsArgvFingerprint, ownListsArgvFingerprintOf,
  ownListsArgvRefusal, ownListsArgvVerdict, ownListsArgvVerdictWith, renderLaunchRow,
} from '../../shared/ownListsLaunch.js';
import { ownListsRecipeVersion, ownListsRecipeVersionOf, ownListsVersionParts } from '../../shared/ownListsResult.js';

type Row = Record<string, unknown>;
const base = (): Row => ({
  env: { CLAUDE_CODE_ONE: '1', CLAUDE_CODE_TWO: 'a.b_c-d' },
  settings: { alpha: 1, nested: { keep: 'l', over: 'l' }, list: [1, 2] },
  compactionSettings: {},
  autoMemory: 'switch',
  flags: ['--setting-sources', 'project', '--tools', 'Read,Grep', '--agents', '{"r":{"d":"x y"}}'],
  surfaceSettings: { beta: 2, nested: { over: 'r', add: 'r' }, list: [3] },
  remoteControl: 'off',
});
const edit = (f: (r: Row) => void): Row => { const r = base(); f(r); return r; };

describe('renderLaunchRow renders a well-formed row', () => {
  const out = renderLaunchRow(base());
  it('merges the settings the way jq `*` does: nested objects merge, right wins a scalar, arrays are replaced', () => {
    expect(out?.settings).toEqual({ alpha: 1, nested: { keep: 'l', over: 'r', add: 'r' }, list: [3], beta: 2 });
  });
  it('spells the merge as compact JSON in jq order: the left key keeps its place, new keys follow', () => {
    expect(out?.settingsText).toBe('{"alpha":1,"nested":{"keep":"l","over":"r","add":"r"},"list":[3],"beta":2}');
  });
  it('a right scalar replaces a left object and a right object replaces a left scalar', () => {
    const r = renderLaunchRow(edit((x) => { x.settings = { a: { b: 1 }, c: 1 }; x.surfaceSettings = { a: 5, c: { d: 1 } }; }));
    expect(r?.settings).toEqual({ a: 5, c: { d: 1 } });
  });
  it('spells DEL as jq does', () => {
    const r = renderLaunchRow(edit((x) => { x.settings = { a: 'x\u007fy' }; x.surfaceSettings = {}; }));
    expect(r?.settingsText).toBe('{"a":"x\\u007fy"}');
  });
  it('keeps the env in the row order, and adds no auto-memory word for a switch row', () => {
    expect(out?.env).toEqual([['CLAUDE_CODE_ONE', '1'], ['CLAUDE_CODE_TWO', 'a.b_c-d']]);
  });
  it('adds the auto-memory word last for an off row', () => {
    const r = renderLaunchRow(edit((x) => { x.autoMemory = 'off'; }));
    expect(r?.env).toEqual([['CLAUDE_CODE_ONE', '1'], ['CLAUDE_CODE_TWO', 'a.b_c-d'], ['CLAUDE_CODE_DISABLE_AUTO_MEMORY', '1']]);
  });
  it('keeps the flag words as words of their own, the agents value raw', () => {
    expect(out?.flags).toEqual(['--setting-sources', 'project', '--tools', 'Read,Grep', '--agents', '{"r":{"d":"x y"}}']);
  });
  it('carries remoteControl', () => {
    expect(out?.remoteControl).toBe('off');
    expect(renderLaunchRow(edit((x) => { x.remoteControl = 'on'; }))?.remoteControl).toBe('on');
  });
  it('does not mutate the row', () => {
    const row = base();
    renderLaunchRow(row);
    expect(row).toEqual(base());
  });
});

describe('ccdFlagLine joins the flag words as ccd does', () => {
  it('single-quotes the word after --agents and joins with one space', () => {
    expect(ccdFlagLine(['--a', 'b', '--agents', '{"x":1}', '--c'])).toBe(`--a b --agents '{"x":1}' --c`);
  });
  it('quotes nothing else', () => {
    expect(ccdFlagLine(['--tools', 'Read,Grep'])).toBe('--tools Read,Grep');
  });
});

describe('renderLaunchRow answers null exactly where the jq errors', () => {
  const refused: [string, unknown][] = [
    ['a row that is null', null],
    ['a row that is an array', []],
    ['a row that is a string', 'row'],
    ['env that is not an object', edit((x) => { x.env = []; })],
    ['env missing', edit((x) => { delete x.env; })],
    ['settings that is not an object', edit((x) => { x.settings = 'a'; })],
    ['settings that is an array', edit((x) => { x.settings = []; })],
    ['compactionSettings that is not an object', edit((x) => { x.compactionSettings = null; })],
    ['an autoMemory that is neither off nor switch', edit((x) => { x.autoMemory = 'on'; })],
    ['an autoMemory missing', edit((x) => { delete x.autoMemory; })],
    ['an env key that is not CLAUDE_CODE_', edit((x) => { x.env = { HOME: '1' }; })],
    ['an env key with a lowercase letter', edit((x) => { x.env = { CLAUDE_CODE_a: '1' }; })],
    ['an env key with a trailing newline', edit((x) => { x.env = { 'CLAUDE_CODE_A\n': '1' }; })],
    ['an env key with a prefix', edit((x) => { x.env = { 'XCLAUDE_CODE_A': '1' }; })],
    ['an env value that is not a string', edit((x) => { x.env = { CLAUDE_CODE_A: 1 }; })],
    ['an env value with a space', edit((x) => { x.env = { CLAUDE_CODE_A: 'a b' }; })],
    ['an env value with a trailing newline', edit((x) => { x.env = { CLAUDE_CODE_A: '1\n' }; })],
    ['an empty env value', edit((x) => { x.env = { CLAUDE_CODE_A: '' }; })],
    ['an env value with a quote', edit((x) => { x.env = { CLAUDE_CODE_A: "a'b" }; })],
    ['flags that is not an array', edit((x) => { x.flags = 'a'; })],
    ['flags missing', edit((x) => { delete x.flags; })],
    ['a flag that is not a string', edit((x) => { x.flags = ['--a', 1]; })],
    ['a flag with a space', edit((x) => { x.flags = ['--a b']; })],
    ['a flag with a quote', edit((x) => { x.flags = ["--a'b"]; })],
    ['a flag with a trailing newline', edit((x) => { x.flags = ['--a\n']; })],
    ['an empty flag', edit((x) => { x.flags = ['']; })],
    ['an agents value with a quote', edit((x) => { x.flags = ['--agents', `{"a":"b'c"}`]; })],
    ['an agents value with a control character', edit((x) => { x.flags = ['--agents', '{"a":"b\u0007c"}']; })],
    ['an agents value with DEL', edit((x) => { x.flags = ['--agents', '{"a":"b\u007fc"}']; })],
    ['surfaceSettings that is not an object', edit((x) => { x.surfaceSettings = 1; })],
    ['surfaceSettings missing', edit((x) => { delete x.surfaceSettings; })],
    ['remoteControl that is neither on nor off', edit((x) => { x.remoteControl = 'maybe'; })],
    ['remoteControl missing', edit((x) => { delete x.remoteControl; })],
  ];
  for (const [name, row] of refused) {
    it(`refuses ${name}`, () => { expect(renderLaunchRow(row)).toBeNull(); });
  }
  it('lets an agents value hold what a plain flag may not (a space, a brace), and only the word after --agents', () => {
    expect(renderLaunchRow(edit((x) => { x.flags = ['--agents', '{"a": "b c"}']; }))).not.toBeNull();
    expect(renderLaunchRow(edit((x) => { x.flags = ['--other', '{"a": "b c"}']; }))).toBeNull();
    expect(renderLaunchRow(edit((x) => { x.flags = ['{"a":"b"}', '--agents']; }))).toBeNull();
  });
  it('lets an empty flags array and empty env through', () => {
    expect(renderLaunchRow(edit((x) => { x.flags = []; x.env = {}; }))).not.toBeNull();
  });
});

describe('the recipe data', () => {
  it('names the three switches, each set to 1', () => {
    expect(OWN_LISTS_SWITCHES).toEqual([
      ['CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL', '1'], ['DISABLE_AUTOUPDATER', '1'], ['CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC', '1'],
    ]);
  });
  it('names the ten added names', () => {
    expect(OWN_LISTS_ADDED_NAMES).toEqual(['PATH', 'LANG', 'TERM', 'HOME', 'CLAUDE_CONFIG_DIR', 'TMUX_TMPDIR', 'TMPDIR', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_AUTH_TOKEN', 'CCRC_CAPTURE_RECORDING']);
  });
  it('names the eight tmux markers, sorted', () => {
    expect(OWN_LISTS_TMUX_MARKERS).toHaveLength(8);
    expect([...OWN_LISTS_TMUX_MARKERS].sort()).toEqual([...OWN_LISTS_TMUX_MARKERS]);
    expect(OWN_LISTS_TMUX_MARKERS).toEqual(['COLORTERM', 'PWD', 'SHELL', 'TERM', 'TERM_PROGRAM', 'TERM_PROGRAM_VERSION', 'TMUX', 'TMUX_PANE']);
  });
  it('names the clean checks\' places', () => {
    expect(OWN_LISTS_MANAGED_PATHS).toEqual(['/etc/claude-code/managed-settings.json', '/etc/claude-code/managed-settings.d']);
    expect(OWN_LISTS_PARENT_SOURCES).toEqual(['.claude', 'CLAUDE.md', 'CLAUDE.local.md']);
    expect(OWN_LISTS_CONFIG_FILE).toBe('.claude.json');
    expect(OWN_LISTS_AFTER_EXIT_ENTRIES).toEqual(['agents', 'plugins', 'skills']);
  });
});

describe('ownListsArgvRefusal, the argv word grammar', () => {
  const passes: [string, readonly unknown[]][] = [
    ['no words', []],
    ['a flag', ['--a']],
    ['a comma list', ['--tools', 'Read,Grep']],
    ['dots, underscores and hyphens', ['a.b_c-d']],
    ['a settings object', ['--settings', '{"a":1}']],
    ['an agents object with a space inside', ['--agents', '{"r":{"d":"x y"}}']],
    ['a value after another value flag', ['--settings', '{"a":1}', '--agents', '{}']],
  ];
  for (const [name, w] of passes) it(`passes ${name}`, () => { expect(ownListsArgvRefusal(w)).toBeNull(); });

  const refuses: [string, readonly unknown[], number][] = [
    ['a number', [1], 0],
    ['an object', ['--a', {}], 1],
    ['a word ending with a semicolon', ['--a', 'a;'], 1],
    ['a semicolon alone', [';'], 0],
    ['a word with a space', ['a b'], 0],
    ['a word with an equals sign', ['x=y'], 0],
    ['an empty word', ['--a', ''], 1],
    ['a word with a newline at its end', ['a\n'], 0],
    ['a settings value with a quote', ['--settings', "{'a':1}"], 1],
    ['a settings value with a control character', ['--settings', '{"a":"\u0007"}'], 1],
    ['a settings value with DEL', ['--settings', '{"a":"\u007f"}'], 1],
    ['a settings value that is an array', ['--settings', '[1]'], 1],
    ['a settings value that is null', ['--settings', 'null'], 1],
    ['a settings value that is a string', ['--settings', '"x"'], 1],
    ['a settings value that is not JSON', ['--settings', 'not json'], 1],
    ['an agents value that is not JSON', ['--agents', 'x'], 1],
    ['an agents value with a quote', ['--agents', `{"a":"b'c"}`], 1],
    ['a settings value ending with a semicolon', ['--settings', '{"a":1};'], 1],
    ['a settings flag with no value', ['--a', '--settings'], 1],
    ['an agents flag with no value', ['--agents'], 0],
  ];
  for (const [name, w, at] of refuses) {
    it(`refuses ${name}, naming word ${at}`, () => {
      const why = ownListsArgvRefusal(w);
      expect(why).not.toBeNull();
      expect(why).toContain(`word ${at} `);
    });
  }

  // The control-character arm alone (review 6098 F3): each value is valid JSON, so `json-not-object` cannot be what refuses it.
  const controlArm: [string, readonly unknown[]][] = [
    ['a settings value with a newline', ['--settings', '{\n"a":1}']],
    ['an agents value with a tab', ['--agents', '{\t"a":1}']],
    ['a settings value with a carriage return', ['--settings', '{\r"a":1}']],
  ];
  for (const [name, w] of controlArm) {
    it(`refuses ${name} at word 1 by the quote-or-control rule`, () => {
      expect(() => JSON.parse(w[1] as string)).not.toThrow();
      expect(ownListsArgvVerdict(w)).toEqual({ index: 1, rule: 'json-quote-or-control' });
      expect(ownListsArgvRefusal(w)).toContain('word 1 ');
    });
  }
  it('each rule has its own reason in the sentence', () => {
    const reasons = new Set([[1], ['a;'], ['--agents'], ['--settings', "{'a':1}"], ['--settings', '[1]'], ['a b']].map((w) => ownListsArgvVerdict(w)?.rule));
    expect(reasons.size).toBe(6);
  });
  it('names the semicolon as the reason for a word that ends with one, whatever flag it follows', () => {
    expect(ownListsArgvRefusal(['a;'])).toMatch(/semicolon/);
    expect(ownListsArgvRefusal(['--settings', '{"a":1};'])).toMatch(/semicolon/);
  });
  it('a value word is judged as a JSON value only after --agents or --settings', () => {
    expect(ownListsArgvRefusal(['--other', '{"a":1}'])).toContain('word 1 ');
  });
  it('names only the first refused word', () => {
    expect(ownListsArgvRefusal(['a b', 'c d'])).toContain('word 0 ');
  });
});

describe('ownListsArgvFingerprint', () => {
  const real = ownListsArgvFingerprint();
  it('is stable', () => { expect(ownListsArgvFingerprint()).toBe(real); });
  it('does not change with the rule\'s sentence', () => {
    expect(ownListsArgvFingerprintOf((w) => ownListsArgvVerdict(w))).toBe(real);
  });
  it('covers every probe the brief names: each answers as the grammar answers', () => {
    expect(JSON.parse(real)).toEqual([
      null, null, 0, 0,
      null, 1, 1, 1,
      null, 0, null, 0, 1, 0,
      1, 1, null, 1,
      1, 1, 1, 1,
      0, 0, 0,
      1,
    ]);
  });
  // A loosened RULE (not a faked answer): the fingerprint and the recipe's version both move with it.
  const { flagWord, quoteOrControl } = OWN_LISTS_ARGV_GRAMMAR;
  const loosened: [string, { flagWord: RegExp; quoteOrControl: RegExp }][] = [
    ['the quote arm removed', { flagWord, quoteOrControl: /[\u0000-\u001f\u007f]/ }],
    ['the control range removed', { flagWord, quoteOrControl: /['\u007f]/ }],
    ['DEL removed', { flagWord, quoteOrControl: /['\u0000-\u001f]/ }],
    ['the carriage return removed from the control class', { flagWord, quoteOrControl: /['\u0000-\u000c\u000e-\u001f\u007f]/ }],
    ['the flag word widened by a slash', { flagWord: /^[A-Za-z0-9,._/-]+$/, quoteOrControl }],
    ['the flag word widened by a colon', { flagWord: /^[A-Za-z0-9,._:-]+$/, quoteOrControl }],
    ['the flag word widened by a plus', { flagWord: /^[A-Za-z0-9,._+-]+$/, quoteOrControl }],
  ];
  it('builds the real rule from the real grammar', () => {
    expect(ownListsArgvFingerprintOf(ownListsArgvVerdictWith(OWN_LISTS_ARGV_GRAMMAR))).toBe(real);
  });
  for (const [name, grammar] of loosened) {
    it(`changes the fingerprint and the recipe version when the rule has ${name}`, () => {
      const fp = ownListsArgvFingerprintOf(ownListsArgvVerdictWith(grammar));
      expect(fp).not.toBe(real);
      expect(ownListsRecipeVersionOf({ ...ownListsVersionParts(), argv: fp })).not.toBe(ownListsRecipeVersion);
    });
  }
  // A rule that differs from the real one on one probe changes the text.
  const probes: [string, (w: readonly unknown[]) => boolean][] = [
    ['the semicolon rule', (w) => w.length === 1 && w[0] === 'a;'],
    ['the space rule', (w) => w.length === 1 && w[0] === 'a b'],
    ['the quote rule', (w) => w[1] === "{'a':1}"],
    ['the array rule', (w) => w[1] === '[1]'],
    ['the control rule', (w) => w[1] === '{"a":"\u0007"}'],
    ['the missing-value rule', (w) => w.length === 1 && w[0] === '--agents'],
    ['the not-a-string rule', (w) => w[0] === 1],
    ['the equals rule', (w) => w[0] === 'x=y'],
  ];
  for (const [name, flips] of probes) {
    it(`changes when ${name} answers another way`, () => {
      const changed = ownListsArgvFingerprintOf((w) => {
        const v = ownListsArgvVerdict(w);
        return flips(w) ? (v === null ? { index: 0 } : null) : v;
      });
      expect(changed).not.toBe(real);
    });
  }
});
