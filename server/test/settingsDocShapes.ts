// Settings S2, review 6018's F1: the paste check's hostile shapes, built at the size cap. The check's timing cases
// (`settings-doc-check.test.ts`) and its per-call masker pin (`settings-doc-scaling.test.ts`) both read them, so the two
// files measure the same texts. Every shape takes the length of its whitespace runs as a parameter: at the run cap it is
// the costliest text the caps admit in its class, and past the cap the same text is refused `too-large` before any masker
// call. A run is spaces after a header's name (`X-Key:`) and before a quote, which the masker's header rule backtracks
// over in time quadratic in the run. Neutral names only: this repository is public.
import {
  SETTINGS_DOC_MAX_CHARS, SETTINGS_DOC_MAX_KEYS, SETTINGS_DOC_MAX_PATH_CHARS, SETTINGS_DOC_MAX_WHITESPACE_RUN,
} from '../../shared/settingsDoc.js';

const CAP = SETTINGS_DOC_MAX_CHARS;
const HEAD = '"version":1,"revision":"abcdef01"';
/** A changes path at a catalogue entry with a placeholder, around the name that fills it. */
const AROUND = ['projects.', '.pool'] as const;
/** The name that fills `AROUND` to a changes path of exactly the path cap, its leading characters `pad`. */
const entryName = (pad: string, run?: number): string =>
  `${pad}${tokens(SETTINGS_DOC_MAX_PATH_CHARS - AROUND[0].length - AROUND[1].length - pad.length, run)}`;
/** A fixture of the generic `sk-` token shape the masker counts, never a real key. */
const FIXTURE_SECRET = `sk-${'a1B2c3D4'.repeat(6)}`;
/** Four characters that keep keys distinct, then a quote, so the header rule may start at the token that follows. */
const tag = (i: number): string => `${String(i).padStart(4, '0')}'`;

/**
 * `len` characters of the header rule's costliest token, back to back: a header's name, a colon, a run of `run` spaces, and
 * a quote, at which the rule's value cannot end, so the rule backtracks over the whole run. A run too long for one token in
 * `len` characters becomes one token holding the longest run that fits.
 */
export function tokens(len: number, run: number = SETTINGS_DOC_MAX_WHITESPACE_RUN): string {
  const one = `X-Key:${' '.repeat(run)}'`;
  if (one.length > len) return `X-Key:${' '.repeat(Math.max(0, len - 7))}'`.slice(0, len);
  let s = '';
  while (s.length + one.length <= len) s += one;
  return s + 'x'.repeat(len - s.length);
}

/** Shape A: one string of `len` characters under an unknown key. */
export const oneString = (len: number, run?: number): string => `{${HEAD},"fleet":{"zz":"${tokens(len, run)}"}}`;

/** Shape B, "packed": an array under an unknown key, packed to the size cap with strings of `len` characters. */
export function packedStrings(len: number, run?: number): string {
  const pre = `{${HEAD},"fleet":{"zz":[`;
  const post = ']}}';
  const n = Math.min(SETTINGS_DOC_MAX_KEYS - 4, Math.floor((CAP - pre.length - post.length + 1) / (len + 3)));
  return `${pre}${Array.from({ length: n }, () => `"${tokens(len, run)}"`).join(',')}${post}`;
}

/** Shape K, "keys": sibling keys of `len` characters under `fleet`, packed to the size cap or the key cap. */
export function packedKeys(len: number, run?: number): string {
  const pre = `{${HEAD},"fleet":{`;
  const post = '}}';
  const member = (i: number): string => `"${tag(i)}${tokens(len - 5, run)}":0`;
  const n = Math.min(SETTINGS_DOC_MAX_KEYS - 3, Math.floor((CAP - pre.length - post.length + 1) / (member(0).length + 1)));
  return `${pre}${Array.from({ length: n }, (_, i) => member(i)).join(',')}${post}`;
}

/** `n` leaves keyed `<prefix><i>`, each holding the same string of tokens, the longest that keeps them within `room`. */
function leaves(n: number, prefix: string, room: number, run?: number): string {
  const keys = Array.from({ length: n }, (_, i) => `"${prefix}${i}":`);
  const bare = keys.join(',').length + 2 * n;
  const value = tokens(Math.max(1, Math.floor((room - bare) / n)), run);
  return keys.map((k) => `${k}"${value}"`).join(',');
}

/**
 * Shape C: four ancestor keys of 250 characters under `fleet`, then leaves to the key cap, each a string that fills the
 * text to the size cap. Each leaf's path, about 1015 characters, is read once for that leaf, and the first hundred are
 * named and masked as problems.
 */
export function shapeC(run?: number): string {
  const ancestors = [0, 1, 2, 3].map((k) => `${tag(k)}${tokens(245, run)}`);
  const n = SETTINGS_DOC_MAX_KEYS - 7;               // version, revision, fleet and the four ancestors
  const pre = `{${HEAD},"fleet":{${ancestors.map((a) => `"${a}":{`).join('')}`;
  const post = '}'.repeat(6);
  return pre + leaves(n, 'l', CAP - pre.length - post.length, run) + post;
}

/**
 * Shape E: one change at a catalogue entry with a placeholder, its path the path cap long, its `from` four ancestor keys of
 * 250 characters deep, then leaves to the key cap, each a string that fills the text to the size cap. Each leaf's joined
 * path, the change's path and the keys below it, about 2030 characters, is read once for that leaf (twice the caps,
 * review 6018's F2): the most any shape hands the masker.
 */
export function shapeE(run?: number): string {
  const ancestors = [0, 1, 2, 3].map((k) => `${tag(k)}${tokens(245, run)}`);
  const n = SETTINGS_DOC_MAX_KEYS - 10;              // version, changes, its element, path, from, to and the four ancestors
  const pre = `{"version":1,"changes":[{"path":"${AROUND[0]}${entryName("name'", run)}${AROUND[1]}","from":{`
    + ancestors.map((a) => `"${a}":{`).join('');
  const post = `${'}'.repeat(5)},"to":null}]}`;
  return pre + leaves(n, 'a', CAP - pre.length - post.length, run) + post;
}

/** Change lines from `line`, packed to the size cap or, at `members` keys a line, the key cap. */
function packedChanges(line: (i: number) => string, members: number): string {
  const pre = '{"version":1,"changes":[';
  const post = ']}';
  const n = Math.min(Math.floor((SETTINGS_DOC_MAX_KEYS - 2) / members),
    Math.floor((CAP - pre.length - post.length + 1) / (line(0).length + 1)));
  return `${pre}${Array.from({ length: n }, (_, i) => line(i)).join(',')}${post}`;
}

/** Shape D2: change lines packed to the size cap, each an unknown path the path cap long, which the check reads whole and
 *  by segment and then names, masked, in a problem. */
export const shapeD2 = (run?: number): string =>
  packedChanges((i) => `{"path":"${tag(i)}${tokens(SETTINGS_DOC_MAX_PATH_CHARS - 5, run)}","from":null,"to":null}`, 4);

/**
 * Shape P: change lines packed to the size cap, each at a catalogue entry whose path is the path cap long, its `from`
 * naming a fixture secret three ancestor keys of 250 characters down. A hundred problems are named, each a joined path of
 * about 1830 characters that the masker reads to mask it.
 */
export function shapeP(run?: number): string {
  const ancestors = [0, 1, 2].map((k) => `${tag(k)}${tokens(245, run)}`);
  const from = `${ancestors.map((a) => `{"${a}":`).join('')}{"${FIXTURE_SECRET}":0}}}}`;
  return packedChanges((i) => `{"path":"${AROUND[0]}${entryName(tag(i), run)}${AROUND[1]}","from":${from},"to":null}`, 8);
}
