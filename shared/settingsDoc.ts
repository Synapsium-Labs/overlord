// The settings document (settings plan 2026-12-13, wave S1; spec 2026-12-08 §2): its shapes, the one check the browser and
// the server both run, the changes a paste asks for, and the resolver that turns `null` into a default. L0, context K: it
// imports nothing outside `shared/` and no `node:*` module. The check never echoes a value: a problem names a path and a
// word, and its line and column in the text, never what the text held there.
import { BOX_SETTING_VALUE_SHAPE, credentialMaskSource, isReleaseTag } from './api.js';
import { EGRESS_MASK, redactCount } from './redact.js';
import { POOL_NAME_RE } from './roster.js';
import {
  SETTING_SECTIONS, UNREADABLE, entryFor, isEntryPrefix, wordsOf, type SettingClass, type SettingEntry,
  type SettingSection,
} from './settingsCatalogue.js';
import { SWITCHES, type SettingSwitchName } from './switches.js';

export const SETTINGS_DOC_VERSION = 1;
/** An export: every section present. `null` means the key holds its default (spec Table 3); `"auto"` means an `auto`
 *  entry holds its derived value, with no override standing (review 5935's F2). A value Export could not read is
 *  `{"unreadable":true}` (`UNREADABLE`), and its path is also listed under `measured.unreadable`. */
export type SettingsDocument = { version: 1; revision: string } & Record<SettingSection, unknown>;
/** A paste: any subset of sections, and the revision of the export it came from, which is required (G23). `null` returns
 *  a key to its default; `{"unreadable":true}` is refused `bad-value`. */
export type SettingsPaste = { version: 1; revision: string } & Partial<Record<SettingSection, unknown>>;
/** A changes file (S8's item, S9's console-side lines): no revision; each change guarded by its own `from`. */
export type SettingsChanges = { version: 1; changes: readonly Change[] };
/** `too-large` (D-9689, its size, depth and width caps): a text longer than `SETTINGS_DOC_MAX_CHARS`, a value nested deeper
 *  than `SETTINGS_DOC_MAX_DEPTH` (review 5961's F10), a key longer than `SETTINGS_DOC_MAX_KEY_CHARS`, more than
 *  `SETTINGS_DOC_MAX_KEYS` keys, a changes line's `path` or a key's own path that passes `SETTINGS_DOC_MAX_PATH_SEGMENTS`
 *  segments or `SETTINGS_DOC_MAX_PATH_CHARS` characters (review 5989's F3, review 6005's F1), or a string longer than
 *  `SETTINGS_DOC_MAX_STRING_CHARS`, or a key or a string holding a whitespace run longer than
 *  `SETTINGS_DOC_MAX_WHITESPACE_RUN` (review 6018's F1), each refused before the check walks it. */
export type DocProblemWord = 'not-json' | 'version' | 'revision-missing' | 'unknown-key' | 'bad-value' | 'secret-value' | 'secret-shape'
  | 'too-large';
const DOC_PROBLEM_WORD_MAP: Record<DocProblemWord, true> = {
  'not-json': true, version: true, 'revision-missing': true, 'unknown-key': true, 'bad-value': true, 'secret-value': true,
  'secret-shape': true, 'too-large': true,
};
/** The longest text the check reads. A whole export of a large fleet is a few tens of kilobytes; the cap bounds the scan's
 *  work on the browser's main thread and the server's event loop (review 5961's F10). */
export const SETTINGS_DOC_MAX_CHARS = 256 * 1024;
/** The deepest a paste may nest, counted in keys from the top. No catalogue path is more than four keys, and no value kind
 *  nests more than one level below its entry (review 5961's F10). */
export const SETTINGS_DOC_MAX_DEPTH = 12;
/** The widths the walk is bounded by (D-9689, review 5989's F3): the longest key, the most keys in the whole text (an
 *  array's elements counted as keys), and the longest path, in segments split on `.` and in characters: a changes line's
 *  `path`, and the path each key of the text ends, joined with dots (review 6005's F1). The longest catalogue key is a few
 *  tens of characters, and a whole export of a large fleet holds a few hundred keys. Before these, one long key with many
 *  children cost 77 s, and a JWT path with many segments about 8 minutes, at the size cap; before the key's own path was
 *  capped, a chain of dotted keys over 4000 leaves cost 13 s at 41 KB. */
export const SETTINGS_DOC_MAX_KEY_CHARS = 256;
export const SETTINGS_DOC_MAX_KEYS = 4096;
export const SETTINGS_DOC_MAX_PATH_SEGMENTS = 32;
export const SETTINGS_DOC_MAX_PATH_CHARS = 1024;
/** The longest string the check reads, counted once its escapes are read: every string scalar, wherever it stands
 *  (review 6018's F1). The masker's header rule costs time quadratic in a run of whitespace after a header's name, so a
 *  text packed with strings of this length, each one such run, costs about the text's length times this cap: at the size
 *  cap it checked in 0.82 s to 0.91 s under the test slice (512: 0.39 s to 0.42 s; 2048: 1.5 s to 1.7 s; before any cap,
 *  the review measured one 64 KiB string at 13.5 s). With the run cap below, the same packed text checks in about 20 ms. It
 *  is the path-character cap, so a changes line's `path`, which is a string too, is held to the one number. Every string a
 *  catalogue row admits or defaults to is shorter; a census pins that. */
export const SETTINGS_DOC_MAX_STRING_CHARS = 1024;
/** The longest run of whitespace (`\s`, counted once escapes are read) a key or a string may hold (review 6018's F1). The
 *  header rule's cost is quadratic in such a run, and the check reads a key's whole path once for every key below it, so a
 *  run in an ancestor key or in a changes line's `path` is read again for each key below it: four keys of 250 characters
 *  over 4000 leaves cost 3.9 s, and one changes path over 4000 keys under its `from` 13.9 s, on a 40 KB text. With every
 *  run at most this long, the same shapes at the size cap, every key the key cap allows, check in 0.2 s to 0.4 s. No
 *  catalogue word, default or written value holds whitespace; a text row, shown only, is held to it too, so the export
 *  never holds a longer run. Paths join on dots, so no run spans two keys. */
export const SETTINGS_DOC_MAX_WHITESPACE_RUN = 16;
/** The most problems the check names: it keeps the first this many it found and answers how many more as `more` (review
 *  5989's F3). */
export const SETTINGS_DOC_MAX_PROBLEMS = 100;
/** An export's revision: 8 lowercase hex (`server/src/settings/revision.ts`). */
const REVISION_SHAPE = /^[0-9a-f]{8}$/;
export const DOC_PROBLEM_WORDS: readonly DocProblemWord[] = Object.keys(DOC_PROBLEM_WORD_MAP) as DocProblemWord[];
export interface DocProblem { readonly path: string; readonly word: DocProblemWord; readonly at?: { line: number; column: number } }
export interface Change { readonly path: string; readonly from: unknown; readonly to: unknown }   // `to` may be `null`: back to the default
/** The resolver's answer: a value to write, or `clear`, an `auto` entry's override removed. */
export type Resolved = { readonly value: unknown } | { readonly clear: true };
export interface ResolvedChange { readonly path: string; readonly from: unknown; readonly to: Resolved }
export type PlanVerdict = 'applies' | 'confirm' | 'restart' | 'do-it-there' | 'refused' | 'moved';
const PLAN_VERDICT_MAP: Record<PlanVerdict, true> = { applies: true, confirm: true, restart: true, 'do-it-there': true, refused: true, moved: true };
export const PLAN_VERDICTS: readonly PlanVerdict[] = Object.keys(PLAN_VERDICT_MAP) as PlanVerdict[];
/** One plan line. Only a line Apply writes (`applies`, `confirm`, `restart`) carries `from` and `to`; a `do-it-there`,
 *  `refused` or `moved` line carries its path, verdict and why, and the catalogue's own class, step-up and place, never a
 *  value, so nothing pasted comes back in a line Apply does not write (review 5989's F2). */
export interface PlanLine { readonly path: string; readonly from?: unknown; readonly to?: Resolved; readonly verdict: PlanVerdict; readonly cls: SettingClass; readonly yoursAlone: boolean; readonly stepUp: boolean; readonly why: string | null; readonly warning: string | null; readonly place: string | null }
/** `stale.moved` is `null` when the list is unknown: the revision's snapshot has left the held map, or the server restarted (D-9659). */
export interface SettingsPlan { readonly revision: string; readonly stale: { readonly moved: readonly string[] | null } | null; readonly lines: readonly PlanLine[]; readonly stepUp: boolean }
export type ApplyOutcome = 'applied' | 'unchanged' | 'refused' | 'moved' | 'unmeasured' | 'skipped';
const APPLY_OUTCOME_MAP: Record<ApplyOutcome, true> = { applied: true, unchanged: true, refused: true, moved: true, unmeasured: true, skipped: true };
export const APPLY_OUTCOMES: readonly ApplyOutcome[] = Object.keys(APPLY_OUTCOME_MAP) as ApplyOutcome[];
export interface ApplyLine { readonly path: string; readonly outcome: ApplyOutcome; readonly detail: string | null }
export interface SettingsApplyAnswer { readonly lines: readonly ApplyLine[]; readonly live: SettingsDocument }

/** The pointer Export writes at an `elsewhere` entry (G17). */
export const doItThere = (place: string): { readonly doItThere: string } => ({ doItThere: place });

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Obj = { [k: string]: Json };
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const sameJson = (a: unknown, b: unknown): boolean => canon(a) === canon(b);
/** JSON with every object's keys in order: equal values spell equal text. */
export function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (isObj(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  return JSON.stringify(v === undefined ? null : v);
}
const [MARK_KEY, MARK_VALUE] = Object.entries(UNREADABLE)[0]!;
/** Whether a value is the export's mark for a value it could not read (`UNREADABLE`). It reads the object's own keys, not its
 *  canonical text, so the walk, which asks at every level, reads each object once, not once per level above it (review
 *  6005's F1). */
export const isUnreadableMark = (v: unknown): boolean =>
  isObj(v) && Object.hasOwn(v, MARK_KEY) && v[MARK_KEY] === MARK_VALUE && Object.keys(v).length === 1;
/** The document's spelling of an `auto` entry's derived value, with no override standing (review 5935's F2). */
export const AUTO_WORD = 'auto';

// ── Where each key sits in the text ─────────────────────────────────────────────────────────────────────────────────

interface At { line: number; column: number }
/** The characters a scalar of a JSON text runs up to. */
const SCALAR_END = ',}] \t\r\n';
/** The end of the JSON string that starts at `i`. */
const stringEnd = (text: string, i: number): number => {
  let k = i + 1;
  while (text[k] !== '"') k += text[k] === '\\' ? 2 : 1;
  return k + 1;
};
/** The end of the whitespace that starts at `i`. */
const wsEnd = (text: string, i: number): number => {
  let k = i;
  while (k < text.length && ' \t\r\n'.includes(text[k]!)) k++;
  return k;
};
/** The JSON string that starts at `at` and ends before `end`, as `JSON.parse` reads it: its escapes are read only when it
 *  holds one. */
const stringAt = (text: string, at: number, end: number): string => {
  const raw = text.slice(at + 1, end - 1);
  return raw.includes('\\') ? (JSON.parse(text.slice(at, end)) as string) : raw;
};
/** Whitespace as the masker's header rule reads it: the same `\s` class, a single character at a time. */
const WHITESPACE = /\s/;
/** Whether `s` holds a run of whitespace longer than `SETTINGS_DOC_MAX_WHITESPACE_RUN` (review 6018's F1). It reads the
 *  text the masker would read, its escapes already read, with the masker's own `\s` class, which is what the header rule's
 *  runs are made of, one UTF-16 unit at a time as that rule reads them. It is one linear scan: each character is tested
 *  once against a one-character class, so no regular expression here can backtrack, and it stops at the first run past
 *  the cap. */
const longWhitespace = (s: string): boolean => {
  let run = 0;
  for (let k = 0; k < s.length; k++) {
    if (!WHITESPACE.test(s[k]!)) run = 0;
    else if (++run > SETTINGS_DOC_MAX_WHITESPACE_RUN) return true;
  }
  return false;
};

/** The line and column of every member key (and array element) of a valid JSON text, keyed by its dotted path. Only ever
 *  run on a text `JSON.parse` accepted and `tooLarge` passed. A key repeated in one object is placed at its last copy, the
 *  one `JSON.parse` keeps, so a problem in the value the check read is placed where that value is written (review 5989's
 *  A8). It keeps the containers open at its place on a list of its own, never on the call stack, so a copy `JSON.parse`
 *  dropped, however deep it nests, is read as far as the text goes and no further (review 6005's F4). */
function locate(text: string): Map<string, At> {
  const out = new Map<string, At>();
  const lineStarts: number[] = [0];
  for (let k = 0; k < text.length; k++) if (text[k] === '\n') lineStarts.push(k + 1);
  const atOf = (pos: number): At => {
    let lo = 0, hi = lineStarts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineStarts[mid]! <= pos) lo = mid; else hi = mid - 1; }
    return { line: lo + 1, column: pos - lineStarts[lo]! + 1 };
  };
  let i = 0;
  const open: { path: string; array: boolean; n: number }[] = [];
  /** At a value whose path is `path`: opens a container, or reads past a scalar. */
  const value = (path: string): void => {
    i = wsEnd(text, i);
    const c = text[i];
    if (c === '{' || c === '[') { i++; open.push({ path, array: c === '[', n: 0 }); return; }
    if (c === '"') { i = stringEnd(text, i); return; }
    while (i < text.length && !SCALAR_END.includes(text[i]!)) i++;
  };
  value('');
  while (open.length > 0) {
    const top = open[open.length - 1]!;
    i = wsEnd(text, i);
    if (text[i] === '}' || text[i] === ']') { i++; open.pop(); continue; }
    if (top.n > 0) i = wsEnd(text, i + 1); // the ',' between members
    if (top.array) {
      const p = `${top.path}.${top.n}`;
      if (!out.has(p)) out.set(p, atOf(i));
      top.n++;
      value(p);
      continue;
    }
    const keyAt = i;
    i = stringEnd(text, i);
    const key = JSON.parse(text.slice(keyAt, i)) as string;
    const p = top.path === '' ? key : `${top.path}.${key}`;
    out.set(p, atOf(keyAt));
    i = wsEnd(text, i) + 1; // ':'
    top.n++;
    value(p);
  }
  return out;
}

/**
 * The first structural cap a text passes, as the path the problem names; or null (D-9689, review 6005's F1). It reads the
 * text, not the parsed document, so a copy of a repeated key that `JSON.parse` dropped is held to the caps as much as the
 * copy it kept (F4). Only run on a text `JSON.parse` accepted. Two passes, each once over the text: the first counts each
 * container's own members, and the second visits the containers in the order they open, as the walk would. It adds a
 * container's members to the key count as it opens it (an array's elements are counted, and named, as keys), and refuses a
 * container nested past the depth cap where it opens. Before it reads past any key, it checks the key's length and its
 * whitespace runs, and then the path the key ends, joined with dots, in characters and in segments split on `.`, as
 * `pathHoldsSecret` splits a path. Before it reads past any string scalar, wherever it stands (a `revision`, a changes
 * line's `path`, `from` and `to`, an array's element, a leaf under any key), it checks the string's length and its
 * whitespace runs, counted once its escapes are read, as the masker would read it (review 6018's F1). So a refusal names a
 * container whose own path every cap has already passed: the one that holds a key or a string too long or holding too long
 * a run, holds a key whose path is too long, opens past the count, or nests too deep. No refusal names a path longer than
 * the caps admit.
 */
function tooLarge(text: string): string | null {
  // The first pass: each container's own members, in the order the containers open.
  const own: number[] = [];
  const counting: number[] = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"') { i = stringEnd(text, i); continue; }
    if (c === '{' || c === '[') {
      own.push(0);
      counting.push(own.length - 1);
      i = wsEnd(text, i + 1);
      if (text[i] !== '}' && text[i] !== ']') own[own.length - 1] = 1;
      continue;
    }
    if (c === ',') own[counting[counting.length - 1]!]!++;
    else if (c === '}' || c === ']') counting.pop();
    i++;
  }
  // The second pass: the caps, in the walk's order.
  let next = 0;
  let count = 0;
  const keys: string[] = [];
  const open: { array: boolean; n: number; chars: number; segs: number }[] = [];
  /** At a value whose path is `keys`, and whose length is `chars` characters and `segs` segments: opens a container, or
   *  refuses it; reads past a scalar, or refuses the string that holds too much, and drops its key. */
  const value = (chars: number, segs: number): string | null => {
    i = wsEnd(text, i);
    const c = text[i];
    if (c !== '{' && c !== '[') {
      if (c === '"') {
        const at = i;
        i = stringEnd(text, i);
        const s = stringAt(text, at, i);
        if (s.length > SETTINGS_DOC_MAX_STRING_CHARS || longWhitespace(s)) return keys.slice(0, -1).join('.');
      } else while (i < text.length && !SCALAR_END.includes(text[i]!)) i++;
      keys.pop();
      return null;
    }
    if (keys.length >= SETTINGS_DOC_MAX_DEPTH) return keys.join('.');
    count += own[next++]!;
    if (count > SETTINGS_DOC_MAX_KEYS) return keys.join('.');
    i++;
    open.push({ array: c === '[', n: 0, chars, segs });
    return null;
  };
  i = 0;
  let hit = value(0, 0);
  while (hit === null && open.length > 0) {
    const top = open[open.length - 1]!;
    i = wsEnd(text, i);
    if (text[i] === '}' || text[i] === ']') { i++; open.pop(); keys.pop(); continue; }
    if (top.n > 0) i = wsEnd(text, i + 1); // the ',' between members
    let key = String(top.n);
    if (!top.array) {
      const keyAt = i;
      i = stringEnd(text, i);
      key = JSON.parse(text.slice(keyAt, i)) as string;
      if (key.length > SETTINGS_DOC_MAX_KEY_CHARS || longWhitespace(key)) return keys.join('.');
      i = wsEnd(text, i) + 1; // ':'
    }
    top.n++;
    const chars = top.chars + (keys.length > 0 ? 1 : 0) + key.length;
    let segs = top.segs + 1;
    for (let d = key.indexOf('.'); d >= 0; d = key.indexOf('.', d + 1)) segs++;
    if (chars > SETTINGS_DOC_MAX_PATH_CHARS || segs > SETTINGS_DOC_MAX_PATH_SEGMENTS) return keys.join('.');
    keys.push(key);
    hit = value(chars, segs);
  }
  return hit;
}

/** The line and column `JSON.parse` names in its message, or the end of the text. */
function parseErrorAt(text: string, message: string): At {
  const lc = /line (\d+) column (\d+)/.exec(message);
  if (lc) return { line: Number(lc[1]), column: Number(lc[2]) };
  const pos = /position (\d+)/.exec(message);
  const p = pos ? Math.min(Number(pos[1]), text.length) : text.length;
  const before = text.slice(0, p).split('\n');
  return { line: before.length, column: before[before.length - 1]!.length + 1 };
}

// ── Values ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const VALUE_ENVELOPE = new RegExp(BOX_SETTING_VALUE_SHAPE);
const ZONE_SHAPE = /^[A-Za-z0-9_+\-/]{1,64}$/;
const isInt = (v: unknown, min: number, max: number): boolean =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** Whether `v` fits an entry's value kind (never `null`, `"auto"` or the unreadable mark: the caller decides those). */
function fits(entry: SettingEntry, v: unknown): boolean {
  const k = entry.value;
  switch (k.kind) {
    case 'choice': case 'box-choice': case 'switch-choice': {
      const words = wordsOf(entry);
      return typeof v === 'string' && words !== null && words.includes(v);
    }
    case 'int': return isInt(v, k.min, k.max);
    case 'size': return typeof v === 'string' && VALUE_ENVELOPE.test(v);
    case 'bool': return typeof v === 'boolean';
    case 'pool': return typeof v === 'string' && POOL_NAME_RE.test(v);
    case 'pools': return Array.isArray(v) && v.every((p) => typeof p === 'string' && POOL_NAME_RE.test(p))
      && new Set(v).size === v.length;
    case 'release-tag': return isReleaseTag(v);
    // A text row is shown only, but the export spells what it read through this check, so a value holding a whitespace run
    // the paste check refuses is spelled unreadable, never exported for the check to refuse whole (review 6018's F1).
    case 'text': return typeof v === 'string' && v.length <= k.max && !longWhitespace(v);
    case 'status': return isObj(v) && Object.keys(v).length === 1 && typeof v['set'] === 'boolean';
    case 'backstop': return isObj(v) && Object.keys(v).length === 2 && isInt(v['hour'], 0, 23)
      && typeof v['zone'] === 'string' && ZONE_SHAPE.test(v['zone']);
    case 'elsewhere': return true;
  }
}

/** Whether a value fits an entry's value kind: the export's own check (`compose.ts`) of what a reader answered. */
export const valueFits = (entry: SettingEntry, v: unknown): boolean => fits(entry, v);

/** The two credential shapes `linear-egress` reads, from their one home (`CREDENTIAL_MASKS`). */
const SHAPES = { genericSk: credentialMaskSource('genericSk'), jwt: credentialMaskSource('jwt') };
/** Whether the shared masker counts `s` as holding a secret, under the two profiles the check runs (review 5952's F4):
 *  `docs` (URL userinfo, query tokens, GitHub and Linear keys, Authorization headers) and `linear-egress` (PEM private-key
 *  blocks, JWTs, the known and generic `sk-` tokens, header and bearer values, secret assignments). */
const holdsSecret = (s: string): boolean => redactCount('docs', s).masked > 0 || redactCount('linear-egress', s, SHAPES).masked > 0;
/** `s` with whatever either profile counts as a secret masked out. */
const maskText = (s: string): string => redactCount('docs', redactCount('linear-egress', s, SHAPES).text).text;
/**
 * A path with whatever either profile counts as a secret masked out, before a problem names it: a key the check refuses
 * is the person's own text, and a problem never echoes a secret. It fails closed: the path is cut at the first segment
 * the masker counts, which becomes one mask, or earlier, at the segment where the masker first changes the whole path (a
 * JWT spread over keys); then what is left is masked whole. Masking a segment in place left part of a secret that spans a
 * dot (`https://@a.b@host`), and `url-userinfo` refuses a dot before a URL, so a userinfo that starts with `@` is counted in
 * its segment alone and not in the dotted path (review 5961's F1). A secret that ends before the cut stays whole, so the
 * last pass finds it. It reads each segment once and the whole path twice, never a join of each run of segments (review
 * 6005's F1). Every path a problem names is within D-9689's path caps, and within twice the caps for a changes line: a
 * secret in its `from` or `to` is named below the change's own `path`, which the caps bound apart from the keys under it
 * (review 6018's F2). Every whitespace run in it is within the run cap.
 */
const maskedPath = (p: string): string => {
  const segs = p.split('.');
  let cut = segs.findIndex(holdsSecret);
  const whole = maskText(p);
  if (whole !== p) {
    // The segment holding the first character the masker changed: a mask holds no dot, so that segment holds the start of
    // what it masked.
    let first = 0;
    while (p[first] === whole[first]) first++;
    let seg = 0;
    for (let d = p.indexOf('.'); d >= 0 && d < first; d = p.indexOf('.', d + 1)) seg++;
    if (cut < 0 || seg < cut) cut = seg;
  } else if (cut < 0 && holdsSecret(p)) cut = 0;
  return maskText(cut < 0 ? p : [...segs.slice(0, cut), EGRESS_MASK].join('.'));
};
/** Whether a path holds a secret, whole or in one segment (review 5959's F1, review 5961's F1): a changes line's `path`,
 *  which D-9689's path caps bound, read once. */
const pathHoldsSecret = (p: string): boolean => holdsSecret(p) || p.split('.').some(holdsSecret);
/** Whether a key the paste descends into holds a secret: the key, whole and by segment (a userinfo that starts with `@` in a
 *  key that holds a dot, review 5961's F1), or the path it ends, whole (a JWT spread over nested keys with its dots, review
 *  5959's F1). Every segment above the key was read when its own key was (a key the live document holds stands as `HELD`,
 *  and a section's name is the form's own), so no ancestor is read again, and the one read of the whole path is bounded by
 *  D-9689's path caps (review 6005's F1; a held key, read as `HELD`, adds at most three characters a segment) and its
 *  whitespace runs by the run cap, so that read costs the masker at most a fixed amount (review 6018's F1). A project
 *  name, an account id or a node is only ever a key. */
const keyHoldsSecret = (key: string, path: string): boolean =>
  holdsSecret(key) || (key.includes('.') && key.split('.').some(holdsSecret)) || holdsSecret(path);

/** What a key the live document holds is scanned as (review 5961's F2). The live document is the server's own text: an id
 *  the roster accepts, such as an `npm_` or `pypi-` name, may look like a token prefix to the masker, and its export must
 *  round-trip. A key no live document holds is scanned as written. */
const HELD = 'held';
const childOf = (node: unknown, key: string): unknown => (isObj(node) && Object.hasOwn(node, key) ? node[key] : undefined);

/**
 * The value at a dotted path of a document, matching keys that hold dots (an account, a project or a decision row may):
 * the live value a paste's dotted key or a change's path names (round 2's F10). `undefined` when the document holds none.
 */
export function liveValueAt(root: unknown, path: string): unknown {
  if (!isObj(root)) return undefined;
  if (Object.hasOwn(root, path)) return root[path];
  for (const k of Object.keys(root)) {
    if (!path.startsWith(`${k}.`)) continue;
    const v = liveValueAt(root[k], path.slice(k.length + 1));
    if (v !== undefined) return v;
  }
  return undefined;
}

/** A change's path as the scan reads it: the key that fills its entry's placeholder is `HELD` when the live document holds
 *  it (review 5961's F2), else the path as written. */
function changeScanPath(path: string, entry: SettingEntry | null, live: SettingsDocument | undefined): string {
  if (live === undefined || entry === null) return path;
  const m = /<(?:node|id|name|row)>/.exec(entry.path);
  if (m === null) return path;
  const prefix = entry.path.slice(0, m.index);
  const suffix = entry.path.slice(m.index + m[0].length);
  if (path.length <= prefix.length + suffix.length || !path.startsWith(prefix) || !path.endsWith(suffix)) return path;
  const filled = path.slice(prefix.length, path.length - suffix.length);
  return liveValueAt(live, `${prefix}${filled}`) === undefined ? path : `${prefix}${HELD}${suffix}`;
}

/** The first changes line whose `path` passes the path caps, as its element of `changes` (D-9689, review 5989's F3); or null.
 *  It reads each path's length before it splits it. A path is a string, so `tooLarge`'s string cap, which is the same number
 *  as the character cap, has read its length first and refused a longer one with the same answer (review 6018's F1); this
 *  holds it to the segment cap, and keeps the character cap its own reading. */
function changePathTooLong(doc: Obj): string | null {
  const changes = doc['changes'];
  if (!Array.isArray(changes)) return null;
  for (let n = 0; n < changes.length; n++) {
    const c: unknown = changes[n];
    const p = isObj(c) ? c['path'] : undefined;
    if (typeof p !== 'string') continue;
    if (p.length > SETTINGS_DOC_MAX_PATH_CHARS || p.split('.').length > SETTINGS_DOC_MAX_PATH_SEGMENTS) return `changes.${n}`;
  }
  return null;
}

/** The first string under `v` (itself included) that the shared masker counts as a secret, as a path suffix; or null. */
function secretUnder(v: unknown, at: string): string | null {
  if (typeof v === 'string') return holdsSecret(v) ? at : null;
  if (Array.isArray(v)) {
    for (let n = 0; n < v.length; n++) { const hit = secretUnder(v[n], `${at}.${n}`); if (hit !== null) return hit; }
    return null;
  }
  if (isObj(v)) {
    for (const key of Object.keys(v)) {
      // The key alone, and the path it ends: a JWT spread over nested keys below a catalogue leaf (review 5961's F3). The
      // problem names that whole path, which `maskedPath` masks (a JWT needs its last dot, so the path above it holds none).
      if (holdsSecret(key) || holdsSecret(`${at}.${key}`)) return `${at}.${key}`;
      const hit = secretUnder(v[key], `${at}.${key}`);
      if (hit !== null) return hit;
    }
  }
  return null;
}

/** The problem one value of one entry has, or null. `liveV` is the live document's value at that path, when the check was
 *  given one: a value equal to it is the server's own text, and is not scanned (review 5961's F2). */
function valueProblem(entry: SettingEntry, path: string, v: unknown, liveV: unknown): { path: string; word: DocProblemWord } | null {
  const secret = liveV !== undefined && sameJson(v, liveV) ? null : secretUnder(v, path);
  if (secret !== null) return { path: secret, word: 'secret-shape' };
  // An export's pointer, a stop and a measured value are ignored by Apply, so whatever they hold is accepted.
  if (entry.write === 'read-only' || entry.value.kind === 'elsewhere') return null;
  // The unreadable mark first, so it is `bad-value` under `secrets` as in every other section (review 5959's F11), unless the
  // live document holds the mark at that key: that is the export pasted back, no change, which `changesOf` drops, so the
  // editor can check its own export (review 5989's F1).
  if (isUnreadableMark(v)) return isUnreadableMark(liveV) ? null : { path, word: 'bad-value' };
  if (entry.section === 'secrets') return fits(entry, v) ? null : { path, word: 'secret-value' };
  if (v === null) return null;
  if (v === AUTO_WORD && entry.default.kind === 'auto') return null;
  return fits(entry, v) ? null : { path, word: 'bad-value' };
}

/** Walks one subtree of a paste, collecting each leaf's problem. A leaf is the first path the catalogue names. `scan` is the
 *  path as the secret scan reads it, a key the live document holds standing as `HELD`; `liveNode` is the live document's
 *  subtree at the same place, or undefined. */
function walk(keys: readonly string[], scan: readonly string[], v: unknown, liveNode: unknown,
  problems: { path: string; word: DocProblemWord }[]): void {
  const path = keys.join('.');
  const entry = entryFor(path);
  if (entry !== null) {
    const p = valueProblem(entry, path, v, liveNode);
    if (p !== null) problems.push(p);
    return;
  }
  // A collection the export could not list (`projects`) is its mark, accepted where the live document holds the same (F1).
  if (isUnreadableMark(v)) { if (!isUnreadableMark(liveNode)) problems.push({ path, word: 'bad-value' }); return; }
  // An object at a path with no entries beneath it is an unknown key even when it is empty (review 5952's F12).
  if (!isObj(v) || (Object.keys(v).length === 0 && !isEntryPrefix(path))) {
    const secret = liveNode !== undefined && sameJson(v, liveNode) ? null : secretUnder(v, path);
    problems.push({ path: secret ?? path, word: secret !== null ? 'secret-shape' : 'unknown-key' });
    return;
  }
  for (const key of Object.keys(v)) {
    // Each key is scanned before the check descends into it: one holding a secret is refused whole, and the problem names
    // its path with the secret masked out, never the key (review 5959's F1). A key the live document holds is not
    // (review 5961's F2).
    const liveChild = childOf(liveNode, key);
    const scanned = [...scan, liveChild === undefined ? key : HELD];
    if (liveChild === undefined && keyHoldsSecret(key, scanned.join('.'))) {
      problems.push({ path: `${path}.${key}`, word: 'secret-shape' });
      continue;
    }
    walk([...keys, key], scanned, v[key], liveChild, problems);
  }
}

/**
 * The browser's check and the server's first check: JSON, `version`, a paste's `revision` (`revision-missing`), every key
 * known to the catalogue, each value's shape, `{"unreadable":true}` refused in a paste, `secrets.*` status only, and no
 * key or string the shared masker (`redactCount`, its `docs` and `linear-egress` profiles) counts as a secret: every key,
 * the top-level ones included, before the check descends into it, a change's path (whole and by segment) and its `from`,
 * and the paste's `revision`, which must then be 8 hex (review 5959's F1, F2; review 5961's F1, F4, F11). A secret's
 * change holds its `from` to the status shape as well as its `to` (review 5989's F2). A text past one of D-9689's caps (its
 * size, depth and width: `SETTINGS_DOC_MAX_*`, a key's own path, a string's length and a whitespace run in a key or a
 * string included) is refused `too-large` before it is walked and before any secret scan. So every text the masker reads,
 * a key, a path or a string, is bounded first, and the check's work grows with the text's length and no faster (review
 * 5961's F10, review 5989's F3, review 6005's F1, review 6018's F1). Each problem carries its line and column, and its
 * path with any secret masked out. It never echoes a value. It keeps the first `SETTINGS_DOC_MAX_PROBLEMS` problems it
 * found, and `more` counts the rest.
 *
 * `live` (D-9690), when given, is the document the paste is checked against (the export the editor loaded, or the server's
 * live one). Two exemptions follow from it, and nothing else: a key it holds at the same place is not scanned for a secret
 * (review 5961's F2), and a value equal to its own value at that key is not scanned either, being no change and the
 * server's own masked text; so is the export's unreadable mark where it holds that mark (review 5989's F1). So an export
 * round-trips whatever its ids look like. Without it every key and value is scanned, and every mark refused.
 */
export function checkDocumentText(text: string, live?: SettingsDocument):
  { ok: true; paste: SettingsPaste } | { ok: true; changes: SettingsChanges }
  | { ok: false; problems: DocProblem[]; more?: number } {
  if (text.length > SETTINGS_DOC_MAX_CHARS) return { ok: false, problems: [{ path: '', word: 'too-large', at: { line: 1, column: 1 } }] };
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch (e) {
    return { ok: false, problems: [{ path: '', word: 'not-json', at: parseErrorAt(text, e instanceof Error ? e.message : '') }] };
  }
  const found: { path: string; word: DocProblemWord }[] = [];
  if (!isObj(doc)) return { ok: false, problems: [{ path: '', word: 'not-json', at: { line: 1, column: 1 } }] };
  // Every structural cap before the walk and before any masker call: the walk's work per key grows with the key's path, and
  // each key may be a problem (review 5961's F10, review 5989's F3, review 6005's F1); the masker's work on a text grows
  // with its length and its whitespace runs (review 6018's F1). Two passes over the text in `tooLarge`, then one over the
  // changes lines' paths. The problem has no line and column, because finding one would read the text as far as the cap
  // refuses.
  const large = tooLarge(text) ?? changePathTooLong(doc);
  if (large !== null) return { ok: false, problems: [{ path: maskedPath(large), word: 'too-large' }] };
  /** A top-level key that is not one this form names: `secret-shape` when it holds a secret, else `unknown-key` (F4). */
  const unknownTop = (key: string): void => { found.push({ path: key, word: holdsSecret(key) ? 'secret-shape' : 'unknown-key' }); };
  if (doc['version'] !== SETTINGS_DOC_VERSION) found.push({ path: 'version', word: 'version' });
  if (Object.hasOwn(doc, 'changes')) {
    const changes = doc['changes'];
    if (!Array.isArray(changes)) found.push({ path: 'changes', word: 'bad-value' });
    else {
      changes.forEach((c, n) => {
        if (!isObj(c) || typeof c['path'] !== 'string' || !Object.hasOwn(c, 'from') || !Object.hasOwn(c, 'to')
          || Object.keys(c).length !== 3) {
          found.push({ path: `changes.${n}`, word: 'bad-value' });
          return;
        }
        // A change's path is the person's text as much as its values, scanned before anything else is decided about it
        // (review 5959's F1); a key the live document holds at its placeholder is not (review 5961's F2).
        const entry = entryFor(c['path']);
        if (pathHoldsSecret(changeScanPath(c['path'], entry, live))) { found.push({ path: c['path'], word: 'secret-shape' }); return; }
        if (entry === null) { found.push({ path: c['path'], word: 'unknown-key' }); return; }
        const liveV = live === undefined ? undefined : liveValueAt(live, c['path']);
        // A secret's `from` is held to the status shape, as its `to` is: text the masker does not count, such as a
        // passphrase, never reaches the plan (review 5989's F2). The export's mark is accepted where the live document
        // holds it, as for `to` (F1).
        if (entry.section === 'secrets' && !fits(entry, c['from']) && !(isUnreadableMark(c['from']) && isUnreadableMark(liveV))) {
          found.push({ path: c['path'], word: 'secret-value' });
          return;
        }
        // A change's `from` is the person's text as much as its `to` (review 5952's F4).
        const fromSecret = liveV !== undefined && sameJson(c['from'], liveV) ? null : secretUnder(c['from'], c['path']);
        if (fromSecret !== null) { found.push({ path: fromSecret, word: 'secret-shape' }); return; }
        const p = valueProblem(entry, c['path'], c['to'], liveV);
        if (p !== null) found.push(p);
      });
    }
    for (const key of Object.keys(doc)) if (key !== 'version' && key !== 'changes') unknownTop(key);
  } else {
    const revision = doc['revision'];
    if (typeof revision !== 'string' || revision === '') found.push({ path: 'revision', word: 'revision-missing' });
    // The revision is scanned as any other string (review 5959's F2), then held to its shape before anything echoes it
    // (review 5961's F11).
    else if (secretUnder(revision, 'revision') !== null) found.push({ path: 'revision', word: 'secret-shape' });
    else if (!REVISION_SHAPE.test(revision)) found.push({ path: 'revision', word: 'bad-value' });
    for (const key of Object.keys(doc)) {
      if (key === 'version' || key === 'revision') continue;
      if (!(SETTING_SECTIONS as readonly string[]).includes(key)) { unknownTop(key); continue; }
      walk([key], [key], doc[key], childOf(live, key), found);
    }
  }
  if (found.length > 0) {
    const where = locate(text);
    // A change's problem sits at its element of `changes`; any other at its own key.
    const changePaths = Array.isArray(doc['changes'])
      ? new Map((doc['changes'] as unknown[]).map((c, n) => [isObj(c) && typeof c['path'] === 'string' ? c['path'] : `changes.${n}`, `changes.${n}`]))
      : new Map<string, string>();
    // The first `SETTINGS_DOC_MAX_PROBLEMS`, in the order the walk found them, are placed and masked; the rest are counted.
    const problems: DocProblem[] = found.slice(0, SETTINGS_DOC_MAX_PROBLEMS).map((p) => {
      const at = where.get(changePaths.get(p.path) ?? p.path) ?? where.get(p.path.split('.')[0]!);
      const path = maskedPath(p.path);
      return at === undefined ? { path, word: p.word } : { path, word: p.word, at };
    });
    problems.sort((a, b) => (a.at?.line ?? 0) - (b.at?.line ?? 0) || (a.at?.column ?? 0) - (b.at?.column ?? 0));
    const more = found.length - problems.length;
    return more > 0 ? { ok: false, problems, more } : { ok: false, problems };
  }
  if (Object.hasOwn(doc, 'changes')) return { ok: true, changes: doc as unknown as SettingsChanges };
  return { ok: true, paste: doc as unknown as SettingsPaste };
}

// ── Changes and the resolver ───────────────────────────────────────────────────────────────────────────────────────

const valueAt = (root: unknown, keys: readonly string[]): unknown => {
  let v: unknown = root;
  for (const k of keys) { if (!isObj(v) || !Object.hasOwn(v, k)) return undefined; v = v[k]; }
  return v;
};

/**
 * The changes a paste asks for: each leaf present in the paste and different from the live document, in the paste's own
 * order. Stops, measured values and read-only rows are skipped, and so is an `elsewhere` pointer pasted back unchanged; a
 * test box key pasted anywhere is a change at its own path, which the catalogue answers with the Test box pointer (F3 (v)).
 * `from` is the live document's value at that path, `null` where it holds none; a dotted key on the paste side is matched
 * against the live document's own keys, so it plans the true `from` (round 2's F10).
 */
export function changesOf(live: SettingsDocument, paste: SettingsPaste): Change[] {
  const out: Change[] = [];
  const visit = (keys: string[], scan: string[], v: unknown, liveNode: unknown): void => {
    const path = keys.join('.');
    const entry = keys.length > 1 ? entryFor(path) : null;
    if (entry !== null) {
      if (entry.write === 'read-only') return;
      const exact = valueAt(live, keys);
      const from = exact !== undefined ? exact : liveValueAt(live, path);
      if (!sameJson(v, from)) out.push({ path, from: from === undefined ? null : from, to: v });
      return;
    }
    // A key holding a secret, which the check refuses (`secret-shape`), is never descended into: no path this returns
    // carries a secret whole (review 5959's F1). A key the live document holds is its own text (review 5961's F2).
    if (!isObj(v)) return;
    for (const k of Object.keys(v)) {
      const liveChild = childOf(liveNode, k);
      const scanned = [...scan, liveChild === undefined ? k : HELD];
      if (liveChild === undefined && keyHoldsSecret(k, scanned.join('.'))) continue;
      visit([...keys, k], scanned, v[k], liveChild);
    }
  };
  for (const section of SETTING_SECTIONS) {
    if (!Object.hasOwn(paste, section)) continue;
    visit([section], [section], paste[section], childOf(live, section));
  }
  return out;
}

/**
 * A document value with `null` read as its entry's catalogue default (spec Table 3): a `value` entry's literal, a `switch`
 * entry's row default from `SWITCHES`, and an `auto` entry's `"auto"`. A key the document does not hold (`undefined`)
 * reads as `null`. The one reader of "null means the default" (call 5594, review 5989's F5): the resolver, the planner, the
 * direction and every writer that reads a change's `from` call it, and none spells the rule itself, so they never disagree
 * on what a null meant.
 */
export function documentValue(entry: SettingEntry, v: unknown): unknown {
  if (v !== null && v !== undefined) return v;
  const d = entry.default;
  if (d.kind === 'value') return d.value;
  if (d.kind === 'switch') return SWITCHES[entry.switch as SettingSwitchName].default;
  return AUTO_WORD;
}

/**
 * The resolver, pure: `null` becomes the entry's default before any writer's `check` and `stepUp` run, read by
 * `documentValue`, and an `auto` entry, for `null` and for `"auto"` alike, becomes `{clear: true}`, which its writer turns
 * into its own act (for a box key, the line is removed from `ccrc.env`, so the sized layer or the built-in default answers
 * again). Review 5935's F4: no box default is read, so nothing here is unmeasured. L4 calls it first; no writer re-derives a
 * default.
 */
export function resolveChange(change: Change, entry: SettingEntry): ResolvedChange {
  const back = change.to === null || (change.to === AUTO_WORD && entry.default.kind === 'auto');
  if (!back) return { path: change.path, from: change.from, to: { value: change.to } };
  if (entry.default.kind === 'auto') return { path: change.path, from: change.from, to: { clear: true } };
  return { path: change.path, from: change.from, to: { value: documentValue(entry, null) } };
}
