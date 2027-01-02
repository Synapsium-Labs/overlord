// Context C12 Kit, L0 vocabulary (Kit W26, slice kit-document-read; spec docs/superpowers/specs/2026-12-25-kit-json-document-design.md
// §2): the whole kit as one JSON document. This file is its shape and its one reader on every side: `judgeKitDocument` judges a parsed
// document, and `readKitDocument` reads a text a person gives, whose size is limited, through it.
// The server composes the document (`server/src/kit/kitDocument.ts`); nothing here writes one.
//
// THE READER JUDGES THE SHAPE, NEVER THE STORE. Whether a source, a package or a layer entry is one the store holds, and whether a
// value may be written back, are the planner's questions, not asked here.
//
// A VALUE HOLDING THE MASK IS ACCEPTED. The read is masked, so a document copied from it may hold the masker's notice where a value
// stood. No field is refused for that: two lines whose names hold it are not one name twice (`hasSecretMaskNotice` is the one check
// of the notice), and an install object is judged on its other fields. Layer keys are never masked, so a key is always judged.
//
// It imports `shared/` siblings only, because the PWA bundles it.
import { hasSecretMaskNotice } from './docsTracker.js';
import { isFleetRole } from './fleetRoles.js';
import type { KitLayerScope } from './kit.js';
import { readKitInstallSource, type KitInstallSource } from './kitInstall.js';
import { isWsProject } from './slug.js';
import { utf8Bytes } from './utf8.js';

/** The one version this build writes and reads. */
export const KIT_DOCUMENT_VERSION = 1;
/** The most UTF-8 bytes of a text a person gives (256 KiB). The server's own answer has no limit: the read shows the whole store. */
export const KIT_DOCUMENT_MAX_BYTES = 256 * 1024;

/** One stored source. `kind` is the store's word as text: whether it matches the store is the planner's question. */
export interface KitDocumentSource {
  readonly name: string;
  readonly kind: string;
  readonly location: string;
  readonly trusted: boolean;
}
/** One stored package, under its stored name. */
export interface KitDocumentPackage {
  readonly name: string;
  readonly source: string;
  readonly version: string;
}
/** A package the document asks to install. */
export interface KitDocumentInstall {
  readonly name: string;
  readonly install: KitInstallSource;
}
export type KitDocumentLayers = Readonly<Record<KitLayerScope, Readonly<Record<string, readonly string[]>>>>;
export interface KitDocument {
  readonly version: typeof KIT_DOCUMENT_VERSION;
  /** Identifies the store the document was read from (`kitStoreDigestOf`). */
  readonly storeDigest: string;
  readonly sources: readonly KitDocumentSource[];
  readonly packages: readonly (KitDocumentPackage | KitDocumentInstall)[];
  readonly layers: KitDocumentLayers;
}

/** Why a text is not a document of this version. */
export type KitDocumentWord =
  | 'too-large' | 'bad-document' | 'document-version' | 'unknown-field' | 'missing-field' | 'duplicate-name'
  | 'bad-source' | 'bad-role' | 'bad-project';
/** The runtime list, derived from the type (D-6048). */
const KIT_DOCUMENT_WORD_MAP: Record<KitDocumentWord, true> = {
  'too-large': true, 'bad-document': true, 'document-version': true, 'unknown-field': true, 'missing-field': true, 'duplicate-name': true,
  'bad-source': true, 'bad-role': true, 'bad-project': true,
};
export const KIT_DOCUMENT_REFUSALS: readonly KitDocumentWord[] = Object.keys(KIT_DOCUMENT_WORD_MAP) as KitDocumentWord[];
/** One problem: its word, and the dotted path of the field it is about (`''` for the whole text). */
export interface KitDocumentProblem {
  readonly path: string;
  readonly word: KitDocumentWord;
}
/** A refused text names at most `KIT_DOCUMENT_MAX_PROBLEMS` of its problems, the first in the reader's order; `total` is how many it
 *  found, and is absent when it named them all. */
export type KitDocumentRead =
  | { readonly ok: true; readonly document: KitDocument }
  | { readonly ok: false; readonly problems: readonly KitDocumentProblem[]; readonly total?: number };
/** The most problems one answer names (a text under the size limit can hold 240,000), and the longest path it names one by: a path
 *  holds the text's own keys, and one long key would otherwise be repeated by every problem under it. */
export const KIT_DOCUMENT_MAX_PROBLEMS = 100;
export const KIT_DOCUMENT_MAX_PATH_CHARS = 200;

// ── The preview (slice kit-document-apply; the spec's §5, Table 4): what `planKitDocument` answers and the console draws ──

/** What a preview line is about. `installed` is slice 3's: no line of it is written yet. */
export type KitDocumentGroup = 'added' | 'removed' | 'trusted' | 'distrusted' | 'hook' | 'installed' | 'kept' | 'refused';
const KIT_DOCUMENT_GROUP_MAP: Record<KitDocumentGroup, true> = {
  added: true, removed: true, trusted: true, distrusted: true, hook: true, installed: true, kept: true, refused: true,
};
export const KIT_DOCUMENT_GROUPS: readonly KitDocumentGroup[] = Object.keys(KIT_DOCUMENT_GROUP_MAP) as KitDocumentGroup[];
/** Why a line is refused, or why a kept layer would be: the layer door's own words, and the document's own for its lines. */
export type KitDocumentLineWord =
  | 'package-missing' | 'source-missing' | 'unknown-source' | 'package-differs' | 'source-differs' | 'install-unavailable'
  | 'seed-first' | 'unknown-package' | 'version-not-concrete' | 'overlord-hook' | 'kit-store' | 'store-unmeasured' | 'store-unreadable';
const KIT_DOCUMENT_LINE_WORD_MAP: Record<KitDocumentLineWord, true> = {
  'package-missing': true, 'source-missing': true, 'unknown-source': true, 'package-differs': true, 'source-differs': true, 'install-unavailable': true,
  'seed-first': true, 'unknown-package': true, 'version-not-concrete': true, 'overlord-hook': true, 'kit-store': true, 'store-unmeasured': true, 'store-unreadable': true,
};
export const KIT_DOCUMENT_LINE_WORDS: readonly KitDocumentLineWord[] = Object.keys(KIT_DOCUMENT_LINE_WORD_MAP) as KitDocumentLineWord[];
/** One line of a preview. `path` is the document's own line, or its section for a stored line the document leaves out; `names` are the
 *  packages, or the source, it is about, sorted; `word` is null but on a `kept` or `refused` line; `text` is the plain words. */
export interface KitDocumentLine {
  readonly group: KitDocumentGroup;
  readonly path: string;
  readonly names: readonly string[];
  readonly word: KitDocumentLineWord | null;
  readonly text: string;
}
export interface KitDocumentPlan {
  /** Names this preview: the apply refuses `plan-moved` when what it would do is no longer what was shown. */
  readonly planHash: string;
  /** Whether the apply asks for the step-up. */
  readonly stepUp: boolean;
  readonly lines: readonly KitDocumentLine[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string';

const problemOf = (path: string, word: KitDocumentWord): KitDocumentProblem =>
  ({ path: path.length > KIT_DOCUMENT_MAX_PATH_CHARS ? `${path.slice(0, KIT_DOCUMENT_MAX_PATH_CHARS)}…` : path, word });

/** Collects the problems of one text, each under its path: the first `KIT_DOCUMENT_MAX_PROBLEMS` by name, the rest by count. */
class Problems {
  readonly list: KitDocumentProblem[] = [];
  total = 0;
  add(path: string, word: KitDocumentWord): void {
    this.total++;
    if (this.list.length < KIT_DOCUMENT_MAX_PROBLEMS) this.list.push(problemOf(path, word));
  }

  /** The object at `path` holds exactly these keys: each absent one and each other one is its own problem. */
  keys(at: string, o: Obj, wanted: readonly string[]): void {
    for (const k of wanted) if (!Object.hasOwn(o, k)) this.add(`${at}${k}`, 'missing-field');
    for (const k of Object.keys(o)) if (!wanted.includes(k)) this.add(`${at}${k}`, 'unknown-field');
  }

  /** A key that is there holds the wanted type; an absent one was already named by `keys`. */
  typed(at: string, o: Obj, key: string, is: (v: unknown) => boolean): void {
    if (Object.hasOwn(o, key) && !is(o[key])) this.add(`${at}${key}`, 'bad-document');
  }
}

/** A valid stand-in for each field of an install object that names something, used where the field holds the mask. */
const INSTALL_STAND_INS: Readonly<Record<string, string>> = { repo: 'o/r', path: 'x', ref: 'x', plugin: 'x', manifest: 'twg-manifest-1' };

/** Whether `readKitInstallSource` accepts the object, reading a masked field as if it held a valid value: what the mask covers
 *  cannot be judged, and every other field still is. */
function isInstall(v: unknown): boolean {
  if (!isObj(v)) return false;
  const judged = Object.fromEntries(Object.entries(v).map(([k, x]) => [
    k, isText(x) && Object.hasOwn(INSTALL_STAND_INS, k) && hasSecretMaskNotice(x) ? INSTALL_STAND_INS[k] : x,
  ]));
  return readKitInstallSource(judged) !== null;
}

/** The lines of one list: each an object, read by `line`, and no two of one name. */
function readLines(p: Problems, key: 'sources' | 'packages', v: unknown, line: (at: string, o: Obj) => void): void {
  if (!Array.isArray(v)) { p.add(key, 'bad-document'); return; }
  const seen = new Set<string>();
  v.forEach((o: unknown, i) => {
    if (!isObj(o)) { p.add(`${key}.${i}`, 'bad-document'); return; }
    const at = `${key}.${i}.`;
    line(at, o);
    const name = Object.hasOwn(o, 'name') ? o['name'] : undefined;
    if (!isText(name) || hasSecretMaskNotice(name)) return;
    if (seen.has(name)) p.add(`${at}name`, 'duplicate-name');
    seen.add(name);
  });
}

function readSource(p: Problems, at: string, o: Obj): void {
  p.keys(at, o, ['name', 'kind', 'location', 'trusted']);
  for (const k of ['name', 'kind', 'location']) p.typed(at, o, k, isText);
  p.typed(at, o, 'trusted', (v) => typeof v === 'boolean');
}

/** A line with an `install` object is an install line, and takes no `source` or `version`; any other is a stored line. */
function readPackage(p: Problems, at: string, o: Obj): void {
  const installs = Object.hasOwn(o, 'install');
  const texts = installs ? ['name'] : ['name', 'source', 'version'];
  p.keys(at, o, installs ? [...texts, 'install'] : texts);
  for (const k of texts) p.typed(at, o, k, isText);
  if (installs && !isInstall(o['install'])) p.add(`${at}install`, 'bad-source');
}

/** Each layer scope's key rule and its word. */
const LAYER_KEYS: Readonly<Record<KitLayerScope, { readonly is: (key: string) => boolean; readonly word: KitDocumentWord }>> = {
  role: { is: isFleetRole, word: 'bad-role' },
  project: { is: isWsProject, word: 'bad-project' },
};
const LAYER_SCOPES = Object.keys(LAYER_KEYS) as readonly KitLayerScope[];

function readLayers(p: Problems, v: unknown): void {
  if (!isObj(v)) { p.add('layers', 'bad-document'); return; }
  p.keys('layers.', v, LAYER_SCOPES);
  for (const scope of LAYER_SCOPES) {
    if (!Object.hasOwn(v, scope)) continue;
    const lists = v[scope];
    if (!isObj(lists)) { p.add(`layers.${scope}`, 'bad-document'); continue; }
    for (const [key, names] of Object.entries(lists)) {
      const at = `layers.${scope}.${key}`;
      if (!LAYER_KEYS[scope].is(key)) p.add(at, LAYER_KEYS[scope].word);
      if (!Array.isArray(names)) { p.add(at, 'bad-document'); continue; }
      names.forEach((n: unknown, i) => { if (!isText(n)) p.add(`${at}.${i}`, 'bad-document'); });
    }
  }
}

const refuse = (path: string, word: KitDocumentWord): KitDocumentRead => ({ ok: false, problems: [problemOf(path, word)] });

/** A JSON text's strings and its structure, in order; a number or a literal matters to nothing here and is skipped. One pass, whatever the
 *  text holds: a pattern that looks for a string from every quote may read the rest of the text once for each. */
function* jsonTokensOf(text: string): Generator<string> {
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    if (c === '"') {
      const from = i;
      for (i++; i < text.length && text.charAt(i) !== '"'; i++) if (text.charAt(i) === '\\') i++;
      yield text.slice(from, i + 1);
    } else if ('{}[],'.includes(c)) yield c;
  }
}

/** The path of the first key an object of the text writes twice, or null. `JSON.parse` keeps the last copy and drops the others
 *  silently, so a layer written twice would lose the operator's first list without a word. Only asked of a text that parsed. */
function repeatedKeyOf(text: string): string | null {
  /** One open value: its path, its keys so far (null for a list), and the key or index of the member being read. */
  const open: { readonly at: string; readonly keys: Set<string> | null; key: string | null; n: number }[] = [];
  for (const token of jsonTokensOf(text)) {
    const top = open[open.length - 1];
    const under = (k: string): string => (top === undefined || top.at === '' ? k : `${top.at}.${k}`);
    if (token === '{' || token === '[') {
      const at = top === undefined ? '' : under(top.keys === null ? String(top.n) : top.key ?? '');
      open.push({ at, keys: token === '{' ? new Set() : null, key: null, n: 0 });
    } else if (token === '}' || token === ']') open.pop();
    else if (token === ',') { if (top !== undefined) { top.n++; top.key = null; } }
    else if (top !== undefined && top.keys !== null && top.key === null) {
      const key = JSON.parse(token) as string;
      if (top.keys.has(key)) return under(key);
      top.keys.add(key);
      top.key = key;
    }
  }
  return null;
}

/** The reader of a text a person gives (pasted or staged): its size is asked first, in bytes, before anything is parsed; then a key
 *  written twice, which is refused alone, since which copy was meant is not known; then the parsed value is judged by
 *  `judgeKitDocument`. */
export function readKitDocument(text: string): KitDocumentRead {
  if (utf8Bytes(text) > KIT_DOCUMENT_MAX_BYTES) return refuse('', 'too-large');
  let doc: unknown;
  try { doc = JSON.parse(text); } catch { return refuse('', 'bad-document'); }
  const repeated = repeatedKeyOf(text);
  return repeated === null ? judgeKitDocument(doc) : refuse(repeated, 'bad-document');
}

/** THE ONE JUDGE of a parsed kit document, on every side: the document as it was given, or every problem with its path and its
 *  word. It asks no size, so the console reads the server's own answer through it, however large the kit is. A document of another
 *  version (any value but the number 1, whatever its type) is refused by that alone: this build does not know its fields. */
export function judgeKitDocument(doc: unknown): KitDocumentRead {
  if (!isObj(doc)) return refuse('', 'bad-document');
  if (Object.hasOwn(doc, 'version') && doc['version'] !== KIT_DOCUMENT_VERSION) return refuse('version', 'document-version');
  const p = new Problems();
  p.keys('', doc, ['version', 'storeDigest', 'sources', 'packages', 'layers']);
  p.typed('', doc, 'storeDigest', isText);
  if (Object.hasOwn(doc, 'sources')) readLines(p, 'sources', doc['sources'], (at, o) => readSource(p, at, o));
  if (Object.hasOwn(doc, 'packages')) readLines(p, 'packages', doc['packages'], (at, o) => readPackage(p, at, o));
  if (Object.hasOwn(doc, 'layers')) readLayers(p, doc['layers']);
  if (p.list.length === 0) return { ok: true, document: doc as unknown as KitDocument };
  return { ok: false, problems: p.list, ...(p.total === p.list.length ? {} : { total: p.total }) };
}
