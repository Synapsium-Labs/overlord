// The own-lists recipe's LAUNCH (Overlord own lists W1c; spec `docs/superpowers/specs/2026-12-14-overlord-own-lists-capture-design.md`
// §4.2 and §3). Ring L0, context C3 (Session Conversation): pure data and pure functions, it imports nothing (not even
// `node:*`), because the test box's agent and the recipe's version (`ownListsResult.ts`, which imports this file) both pull it in.
//
// Four things live here, each with one owner:
//  1. `renderLaunchRow`, the TypeScript twin of `ccd/ccd`'s `PROFILE_ROW_JQ` for the one rendering the capture asks of it
//     (`sf=1`, `am=""`, `cw=""`). LEGITIMATELY DIFFERENT from the jq (another host: the test box has no `ccd` and no bash).
//     `server/test/own-lists-render-parity.test.ts` runs both over every surfaced role's row and over edited rows, so the two
//     spellings cannot drift unseen.
//  2. The recipe's named additions to that rendering (the switches, the names the box adds to the process environment).
//  3. The clean checks' named places (managed settings, parent instruction sources, the config file, the after-exit entries).
//  4. THE argv word grammar (`ownListsArgvRefusal`) the agent's pane command obeys, and its fingerprint, which the recipe's
//     version covers, so a change in what the grammar answers is a new recipe.

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** What the capture needs of a row, rendered: the merged settings (parsed, and as jq's `tojson` spells them), the
 *  environment as ordered pairs, the flag words as words of their own (unquoted), and the remote-control word. */
export interface RenderedLaunchRow {
  readonly settings: Readonly<Record<string, unknown>>;
  readonly settingsText: string;
  readonly env: readonly (readonly [string, string])[];
  readonly flags: readonly string[];
  readonly remoteControl: 'on' | 'off';
}

/** An env key and an env value, as `PROFILE_ROW_JQ` checks them (whole-string anchors; `$` would match before a final newline in some engines). */
const ENV_KEY = /^CLAUDE_CODE_[A-Z_]+$/;
const ENV_VALUE = /^[A-Za-z0-9._-]+$/;
/** A flag word, and a `--agents` value's refusal (a quote or a control character). */
const FLAG_WORD = /^[A-Za-z0-9,._-]+$/;
const QUOTE_OR_CONTROL = /['\u0000-\u001f\u007f]/;

/** jq's `*`: objects merge recursively, anything else on the right wins; a key keeps the left's place, a new key follows.
 *  Exported so the agent's composition (`agent/src/testbox/captureOwnLists.ts`) reuses this one rule for the `--settings` value. */
export function jqMerge(left: Obj, right: Obj): Obj {
  const out = new Map<string, unknown>(Object.entries(left));
  for (const [k, rv] of Object.entries(right)) {
    const lv = out.get(k);
    out.set(k, isObj(lv) && isObj(rv) ? jqMerge(lv, rv) : rv);
  }
  return Object.fromEntries(out);
}

/** The row's shape, as the jq checks it with `sf` set. */
function rowWellFormed(x: unknown): x is Obj {
  if (!isObj(x) || !isObj(x.env) || !isObj(x.settings) || !isObj(x.compactionSettings)) return false;
  if (x.autoMemory !== 'off' && x.autoMemory !== 'switch') return false;
  for (const [k, v] of Object.entries(x.env)) {
    if (!ENV_KEY.test(k) || typeof v !== 'string' || !ENV_VALUE.test(v)) return false;
  }
  if (!Array.isArray(x.flags) || !isObj(x.surfaceSettings) || (x.remoteControl !== 'on' && x.remoteControl !== 'off')) return false;
  const flags: unknown[] = x.flags;
  if (!flags.every((w) => typeof w === 'string')) return false;
  return flags.every((w, i) => (i > 0 && flags[i - 1] === '--agents' ? !QUOTE_OR_CONTROL.test(w as string) : FLAG_WORD.test(w as string)));
}

/** jq's `tojson` of a value: compact, and DEL as `\u007f` (`JSON.stringify` leaves it raw; jq escapes it). */
const jqToJson = (v: unknown): string => JSON.stringify(v).replace(/\u007f/g, '\\u007f');

/** The row, rendered as `PROFILE_ROW_JQ` renders it with `sf=1`, `am=""`, `cw=""`; null exactly where the jq errors ("malformed row"). */
export function renderLaunchRow(row: unknown): RenderedLaunchRow | null {
  if (!rowWellFormed(row)) return null;
  const settings = jqMerge(row.settings as Obj, row.surfaceSettings as Obj);
  const env: [string, string][] = Object.entries(row.env as Record<string, string>).map(([k, v]) => [k, v]);
  if (row.autoMemory === 'off') env.push(['CLAUDE_CODE_DISABLE_AUTO_MEMORY', '1']);
  return { settings, settingsText: jqToJson(settings), env, flags: [...(row.flags as string[])], remoteControl: row.remoteControl as 'on' | 'off' };
}

/** The flag words as ccd joins them: the word after `--agents` wrapped in single quotes, all joined by one space. */
export function ccdFlagLine(flags: readonly string[]): string {
  return flags.map((w, i) => (i > 0 && flags[i - 1] === '--agents' ? `'${w}'` : w)).join(' ');
}

/** The switches the recipe adds to the row's environment (spec §4.2): no marketplace install, no self-update, no non-essential traffic. */
export const OWN_LISTS_SWITCHES: readonly (readonly [string, string])[] = [
  ['CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL', '1'],
  ['DISABLE_AUTOUPDATER', '1'],
  ['CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC', '1'],
];

/** The names the box adds to the build's process environment (names only; their values are the box's own). */
export const OWN_LISTS_ADDED_NAMES: readonly string[] = [
  'PATH', 'LANG', 'TERM', 'HOME', 'CLAUDE_CONFIG_DIR', 'TMUX_TMPDIR', 'TMPDIR', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_AUTH_TOKEN', 'CCRC_CAPTURE_RECORDING',
];

/** The names tmux itself adds to a pane's environment, measured on tmux 3.6 (a pane started through `env` on a private
 *  server): the spec names four, the measurement found eight. Sorted. */
export const OWN_LISTS_TMUX_MARKERS: readonly string[] = [
  'COLORTERM', 'PWD', 'SHELL', 'TERM', 'TERM_PROGRAM', 'TERM_PROGRAM_VERSION', 'TMUX', 'TMUX_PANE',
];

/** The clean checks' named places. Managed settings (a file and a drop-in directory) bind a build whatever its flags say. */
export const OWN_LISTS_MANAGED_PATHS: readonly string[] = ['/etc/claude-code/managed-settings.json', '/etc/claude-code/managed-settings.d'];
/** The instruction sources a directory above the work folder may hold, which the build would read. */
export const OWN_LISTS_PARENT_SOURCES: readonly string[] = ['.claude', 'CLAUDE.md', 'CLAUDE.local.md'];
/** The one file a clean config directory may hold before the run. */
export const OWN_LISTS_CONFIG_FILE = '.claude.json';
/** The entries the config directory may not hold after the build exits. */
export const OWN_LISTS_AFTER_EXIT_ENTRIES: readonly string[] = ['agents', 'plugins', 'skills'];

/** Why a word is refused, in the rule's own terms. The fingerprint reads these codes, the sentence is built from them. */
type ArgvRule = 'not-a-string' | 'semicolon' | 'json-missing' | 'json-quote-or-control' | 'json-not-object' | 'word-shape';
const ARGV_RULE_TEXT: Record<ArgvRule, string> = {
  'not-a-string': 'is not a string',
  semicolon: 'ends with a semicolon, which tmux reads as a command separator',
  'json-missing': 'has no value after it',
  'json-quote-or-control': 'holds a quote or a control character',
  'json-not-object': 'is not one JSON object',
  'word-shape': 'is not made of letters, digits, comma, dot, underscore and hyphen',
};
const JSON_VALUE_FLAGS: readonly string[] = ['--agents', '--settings'];

function isJsonObjectText(w: string): boolean {
  try { return isObj(JSON.parse(w)); } catch { return false; }
}

/** The argv rule's two patterns. The rule is a function of them, so a test can build a loosened rule and show the
 *  fingerprint (and so the recipe's version) moves with it. */
export interface OwnListsArgvGrammar {
  /** What a plain word must match (letters, digits and `,._-`). */
  readonly flagWord: RegExp;
  /** What a `--agents` or `--settings` value may not hold (a quote or a control character). */
  readonly quoteOrControl: RegExp;
}
export const OWN_LISTS_ARGV_GRAMMAR: OwnListsArgvGrammar = { flagWord: FLAG_WORD, quoteOrControl: QUOTE_OR_CONTROL };

export type OwnListsArgvVerdict = { readonly index: number; readonly rule: ArgvRule } | null;

/** The verdict function of a grammar: the first refused word of `words` and the rule it broke, or null when every word passes. */
export function ownListsArgvVerdictWith(grammar: OwnListsArgvGrammar): (words: readonly unknown[]) => OwnListsArgvVerdict {
  return (words) => argvVerdictOf(grammar, words);
}

function argvVerdictOf(grammar: OwnListsArgvGrammar, words: readonly unknown[]): OwnListsArgvVerdict {
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (typeof w !== 'string') return { index: i, rule: 'not-a-string' };
    if (w.endsWith(';')) return { index: i, rule: 'semicolon' };
    const prev = i > 0 ? words[i - 1] : undefined;
    if (typeof prev === 'string' && JSON_VALUE_FLAGS.includes(prev)) {
      if (grammar.quoteOrControl.test(w)) return { index: i, rule: 'json-quote-or-control' };
      if (!isJsonObjectText(w)) return { index: i, rule: 'json-not-object' };
    } else if (!grammar.flagWord.test(w)) return { index: i, rule: 'word-shape' };
  }
  const last = words[words.length - 1];
  if (typeof last === 'string' && JSON_VALUE_FLAGS.includes(last)) return { index: words.length - 1, rule: 'json-missing' };
  return null;
}

/** The real rule: {@link ownListsArgvVerdictWith} over {@link OWN_LISTS_ARGV_GRAMMAR}. */
export const ownListsArgvVerdict: (words: readonly unknown[]) => OwnListsArgvVerdict = ownListsArgvVerdictWith(OWN_LISTS_ARGV_GRAMMAR);

/** THE argv word grammar: the words after the build, as the agent's pane command passes them. Null when every word passes,
 *  else one sentence naming the first refused word's index and why. A `--agents` or `--settings` takes one JSON object as
 *  the next word (no quote or control character in it); any other word is letters, digits and `,._-`; no word ends with `;`. */
export function ownListsArgvRefusal(words: readonly unknown[]): string | null {
  const v = ownListsArgvVerdict(words);
  if (v === null) return null;
  return `word ${v.index} of the build's arguments ${ARGV_RULE_TEXT[v.rule]}`;
}

/** The probe table the fingerprint reads. The first eighteen probes are the original table (do not reorder them). The
 *  next seven are what tells the rule's patterns apart: a quote, a raw DEL and a whitespace control each inside VALID JSON
 *  (so `json-not-object` cannot refuse them first), and one flag-boundary character each (`/`, `:`, `+`) in a plain word;
 *  the last is a raw carriage return in valid JSON. The table is finite: a new flag-word character, or a loosening of the
 *  control class, needs its probe appended here or the fingerprint and the recipe's version do not move. */
const ARGV_PROBES: readonly (readonly unknown[])[] = [
  [], ['--a'], ['a;'], ['a b'],
  ['--settings', '{"a":1}'], ['--settings', "{'a':1}"], ['--settings', '[1]'], ['--settings', '{"a":"\u0007"}'],
  ['--agents', '{"r":{"d":"x"}}'], ['--agents'], ['--tools', 'Read,Grep'], ['x=y'], ['--settings', '{"a":1};'], [1],
  ['--settings', 'not json'], ['--settings', 'null'], ['--agents', '{"a":1}', 'x'], ['a', ''],
  ['--settings', '{"a":"it\'s"}'], ['--settings', '{"a":"\u007f"}'], ['--settings', '{\n"a":1}'], ['--agents', '{\t"a":1}'],
  ['a/b'], ['a:b'], ['a+b'], ['--settings', '{\r"a":1}'],
];

/** What `rule` answers on the probe table, as text: for each probe, null or the index of the first refused word. A change in
 *  what the rule answers on any probe changes it; a change of how the rule's source or its sentence is spelled does not.
 *  The rule is a parameter so a test can show a changed rule changes the text. */
export function ownListsArgvFingerprintOf(rule: (words: readonly unknown[]) => { readonly index: number } | null): string {
  return JSON.stringify(ARGV_PROBES.map((p) => rule(p)?.index ?? null));
}

/** The rule's answers over the fixed probe table; the recipe's version covers it. */
export function ownListsArgvFingerprint(): string {
  return ownListsArgvFingerprintOf(ownListsArgvVerdict);
}
