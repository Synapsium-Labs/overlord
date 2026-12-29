// Context C12 Kit, L1 policy (Kit W25, Task 3; plan docs/superpowers/plans/2026-12-18-kit-w25-install.md). The ONE decider that
// reads a fetched repository tree and answers which packages it holds, or one refusal word. The test box's kit runner builds the
// `KitTree` from a git checkout (no link followed out of it, no `.git`) and calls `checkKitTree`; the server applies
// the server's `installDecide.ts#sourceNameTakenOf` and `checkMatchesSource` when a check arrives, because the box cannot see the
// catalogue or what the operator typed. Pure: it imports `shared/` siblings only (the PWA bundles them), makes no I/O and reads no clock.

import { KIT_STORE_NAME_RE, isKitStoreHoldable } from './kit.js';
import {
  KIT_CHECK_LIMITS, KIT_PATH_RE, KIT_PLUGIN_NAME_RE, KIT_TEMPLATE_PATH_RE, KIT_TWG_PLUGIN, KIT_TWG_SOURCE_NAME, isShowableName,
  type KitCheckedPackage, type KitCheckedParts, type KitFetchRefusal, type KitInstallSource,
} from './kitInstall.js';
import { utf8Bytes, utf8CodePointBytes } from './utf8.js';

/** An install may hold at most this many bytes of regular files, and this many files (regular files and links), in the tree. */
export const KIT_INSTALL_MAX_BYTES = 64 * 1024 * 1024;
export const KIT_INSTALL_MAX_FILES = 2000;
/** A package shows at most this many `flows/*.json` templates, each of at most this many UTF-8 bytes of text. Derived from
 *  `KIT_CHECK_LIMITS` (the check reader's bounds, `shared/kitInstall.ts`), the one definition: a template this check shows is one
 *  the reader accepts. */
export const KIT_TEMPLATE_MAX = KIT_CHECK_LIMITS.templates;
export const KIT_TEMPLATE_MAX_BYTES = KIT_CHECK_LIMITS.templateBytes;

/** One entry of the fetched tree. `path` is repository-relative and `/`-separated, with no leading `./`. A `link` carries its
 *  `target` and never counts toward bytes; `bytes` is a regular file's size. */
export interface KitTreeEntry { path: string; kind: 'file' | 'link' | 'dir' | 'other'; bytes: number; exec: boolean; target: string | null }
/** The tree and the text of the files the check asks for, by repository-relative path. The contract the box meets: the text of
 *  every `.json` file of at most 64 KiB, and the first 4 KiB of every `.md` file. A text the check needs that is missing (a
 *  manifest, a hooks or servers file, a `SKILL.md`, an agent or command, whatever a manifest names by path) is
 *  `manifest-unreadable`: a hook is never left unshown. A template with no text is left out and named in the result's detail. */
export interface KitTree { entries: KitTreeEntry[]; texts: ReadonlyMap<string, string> }

/** `roots` maps each package's name to the repository-relative directory the check decided it lives in (`''` for the repository
 *  root; for a wrapped skill, the skill folder), so the runner packs from the check's own decision and re-derives nothing. It is a
 *  plain record (not a Map) so it survives JSON. A package name is `<plugin>@<source>` and holds an `@`, so it can never be
 *  `__proto__`, `constructor` or any other name an object already owns; `Object.fromEntries` defines own keys either way. */
export type KitCheckResult =
  | { ok: true; packages: KitCheckedPackage[]; roots: Readonly<Record<string, string>>; sourceName: string; detail: string | null }
  | { ok: false; refusal: KitFetchRefusal; detail: string };

class Refuse extends Error {
  readonly refusal: KitFetchRefusal;
  readonly detail: string;
  constructor(refusal: KitFetchRefusal, detail: string) {
    super(detail);
    this.refusal = refusal;
    this.detail = detail;
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const byString = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const sortedUnique = (xs: Iterable<string>): string[] => [...new Set(xs)].sort(byString);

function parseJson(text: string): unknown | undefined {
  try { return JSON.parse(text) as unknown; } catch { return undefined; }
}

const unreadable = (why: string): Refuse => new Refuse('manifest-unreadable', why);

/** A package's place in the tree: the directory it lives in (`''` for the repository root) and its files, by path relative to it. */
interface Scope { root: string; files: Map<string, KitTreeEntry> }

function scopeOf(tree: KitTree, root: string): Scope | null {
  const prefix = root === '' ? '' : `${root}/`;
  const files = new Map<string, KitTreeEntry>();
  for (const e of tree.entries) {
    if (e.kind === 'dir' || e.kind === 'other') continue;
    if (prefix === '' ? true : e.path.startsWith(prefix)) files.set(e.path.slice(prefix.length), e);
  }
  return root === '' || files.size > 0 ? { root, files } : null;
}

const isFileIn = (s: Scope, rel: string): boolean => s.files.get(rel)?.kind === 'file';
const fullPath = (s: Scope, rel: string): string => (s.root === '' ? rel : `${s.root}/${rel}`);

/** A manifest file the scope holds: `undefined` when the scope has none, the parsed value when it reads; a manifest present but
 *  not carried as text, or not JSON, is `manifest-unreadable`. */
function readManifest(tree: KitTree, s: Scope, rel: string): unknown | undefined {
  refuseLinkOn(s, rel);
  const e = s.files.get(rel);
  if (e === undefined) return undefined;
  const path = fullPath(s, rel);
  if (e.kind === 'link') throw unreadable(`${path} is a link`);
  const text = tree.texts.get(path);
  if (text === undefined) throw unreadable(`${path} could not be read`);
  const v = parseJson(text);
  if (v === undefined) throw unreadable(`${path} is not JSON`);
  return v;
}

type PartKind = 'hooks' | 'mcpServers' | 'lspServers';

/** The names in a hooks or servers map: hooks map an event to a list, servers a name to an object; any other value is a form
 *  this check does not read, so it is refused rather than shown as fewer parts. */
function mapNames(v: unknown, kind: PartKind, where: string): string[] {
  if (!isObj(v)) throw unreadable(`${where} is not an object`);
  for (const [k, x] of Object.entries(v)) {
    if (kind === 'hooks' ? !Array.isArray(x) : !isObj(x)) throw unreadable(`${where} holds "${k}" in a form this check does not read`);
  }
  return Object.keys(v);
}

/** The names a JSON file of the package declares under `kind` (`hooks/hooks.json`, `.mcp.json`, or a file a manifest names). A file
 *  whose text the tree does not carry, or that is not the JSON object it must be, is refused: a hook is never left unshown. */
function namesInFile(tree: KitTree, s: Scope, rel: string, kind: PartKind): string[] {
  const path = fullPath(s, rel);
  refuseLinkOn(s, rel);
  const e = s.files.get(rel);
  if (e === undefined || e.kind !== 'file') throw unreadable(`${path} is named as the package's ${kind} but is not a file of it`);
  const text = tree.texts.get(path);
  if (text === undefined) throw unreadable(`${path} could not be read`);
  const v = parseJson(text);
  if (!isObj(v)) throw unreadable(`${path} is not a JSON object`);
  // A servers file may be flat: server names at the top level, each an object, with no `mcpServers` or `lspServers` wrapper.
  if (kind !== 'hooks' && !Object.prototype.hasOwnProperty.call(v, kind)) return mapNames(v, kind, `${path} (flat)`);
  // With the wrapper present nothing else may stand beside it: a sibling entry would be read by a flat reader and skipped here.
  // A hooks file holds `hooks` and at most a `description` (as `inlineHookNames` holds the manifest's inline form): any other key,
  // a `modules` list above all (a plugin with one is a mod, which runs JavaScript in every session), is code or a form this check
  // does not show, so it is refused, the key and the path named (D-9973).
  const stray = kind === 'hooks' ? Object.keys(v).filter((k) => k !== 'hooks' && k !== 'description') : Object.keys(v).filter((k) => k !== kind);
  if (stray.length > 0) {
    throw unreadable(kind === 'hooks' ? `${path} holds "${stray[0]!}", a key a hooks file may not carry beside hooks and description` : `${path} holds "${stray[0]!}" beside a ${kind} wrapper`);
  }
  return mapNames(v[kind], kind, `${path} ${kind}`);
}

/** A manifest's inline `hooks` object: events as keys, or the hooks file's wrapper `{ "hooks": { … } }` (with at most a
 *  `description` beside it, which names no event), which is unwrapped. Anything beside the wrapper's `hooks` is refused. */
function inlineHookNames(v: Record<string, unknown>): string[] {
  if (!Object.prototype.hasOwnProperty.call(v, 'hooks')) return mapNames(v, 'hooks', `the manifest's hooks`);
  const stray = Object.keys(v).filter((k) => k !== 'hooks' && k !== 'description');
  if (stray.length > 0) throw unreadable(`the manifest's hooks holds "${stray[0]!}" beside a hooks wrapper`);
  return mapNames(v['hooks'], 'hooks', `the manifest's hooks wrapper`);
}

/** A path a manifest names, relative to the package root: `./` allowed, `.` and empty segments dropped, never climbing out. */
function resolveRel(p: string, kind: string): string {
  if (p.startsWith('/')) throw unreadable(`the manifest's ${kind} names "${p}", an absolute path`);
  const stack: string[] = [];
  for (const seg of p.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (stack.length === 0) throw unreadable(`the manifest's ${kind} names "${p}", which leaves the package`);
      stack.pop();
    } else stack.push(seg);
  }
  if (stack.length === 0) throw unreadable(`the manifest's ${kind} names "${p}", which is no file`);
  return stack.join('/');
}

/** Every `kind` name the package declares: its default file, and what each declarer (the plugin manifest, and for a marketplace
 *  entry the entry too) gives inline, by one path, or by a list of paths. Any other present form is refused. The union is returned. */
function declaredNames(tree: KitTree, s: Scope, kind: PartKind, defaultRel: string, declarers: readonly Record<string, unknown>[]): string[] {
  const out: string[] = [];
  const dflt = s.files.get(defaultRel);
  if (dflt !== undefined) out.push(...namesInFile(tree, s, defaultRel, kind));
  for (const d of declarers) {
    const v = d[kind];
    if (v === undefined) continue;
    if (isObj(v)) { out.push(...(kind === 'hooks' ? inlineHookNames(v) : mapNames(v, kind, `the manifest's ${kind}`))); continue; }
    const paths = typeof v === 'string' ? [v] : Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : null;
    if (paths === null) throw unreadable(`the manifest's ${kind} is in a form this check does not read`);
    for (const p of paths) out.push(...namesInFile(tree, s, resolveRel(p, kind), kind));
  }
  return sortedUnique(out);
}

/** The names in a monitors list: a list of objects each with a `name`, or an object of names to objects, either of them also under a
 *  `monitors` wrapper. Any other form is refused. */
function monitorNamesIn(v: unknown, where: string, wrapped = false): string[] {
  const bad = (why: string): Refuse => unreadable(`${where} ${why}`);
  if (Array.isArray(v)) {
    return v.map((m) => {
      if (!isObj(m) || typeof m['name'] !== 'string' || m['name'] === '') throw bad('holds a monitor with no name');
      return m['name'];
    });
  }
  if (!isObj(v)) throw bad('is not a list of monitors');
  if (!wrapped && Object.prototype.hasOwnProperty.call(v, 'monitors')) {
    const stray = Object.keys(v).filter((k) => k !== 'monitors');
    if (stray.length > 0) throw bad(`holds "${stray[0]!}" beside a monitors wrapper`);
    return monitorNamesIn(v['monitors'], where, true);
  }
  for (const [k, x] of Object.entries(v)) if (!isObj(x)) throw bad(`holds "${k}" in a form this check does not read`);
  return Object.keys(v);
}

/** The monitors the package starts: `monitors/monitors.json`, unless a manifest's `monitors` key (or `experimental.monitors`)
 *  replaces it, and then what the key gives, inline or by path. A monitors file that is there and cannot be read is refused. */
function monitorNames(tree: KitTree, s: Scope, declarers: readonly Record<string, unknown>[]): string[] {
  const fromFile = (rel: string): string[] => {
    const path = fullPath(s, rel);
    refuseLinkOn(s, rel);
    const e = s.files.get(rel);
    if (e === undefined || e.kind !== 'file') throw unreadable(`${path} is named as the package's monitors but is not a file of it`);
    const text = tree.texts.get(path);
    if (text === undefined) throw unreadable(`${path} could not be read`);
    const v = parseJson(text);
    if (v === undefined) throw unreadable(`${path} is not JSON`);
    return monitorNamesIn(v, path);
  };
  const keyed = declarers.filter((d) => d['monitors'] !== undefined);
  if (keyed.length === 0) return s.files.has(DEFAULT_MONITORS) ? sortedUnique(fromFile(DEFAULT_MONITORS)) : [];
  const out: string[] = [];
  const read: string[] = [];
  for (const d of keyed) {
    const v = d['monitors'];
    const paths = pathListOf(v);
    if (paths === null) out.push(...monitorNamesIn(v, `the manifest's monitors`));
    else for (const p of paths) { const rel = resolveRel(p, 'monitors'); read.push(rel); out.push(...fromFile(rel)); }
  }
  // The key replaces the default file; one left there that the key does not also name would be shown by no one.
  if (s.files.has(DEFAULT_MONITORS) && !read.includes(DEFAULT_MONITORS)) throw unreadable(`the manifest's monitors replaces ${fullPath(s, DEFAULT_MONITORS)}, which is still there`);
  return sortedUnique(out);
}

/** The fewest bytes of the file a carried text can stand for, so a text the cut left short is never taken as the whole file.
 *  The raw text is counted (a byte-order mark is three bytes of the file), in UTF-8, except that a U+FFFD counts as one byte:
 *  the box decodes the 4 KiB head as UTF-8 and writes one U+FFFD per maximal subpart: one for each byte that starts no valid
 *  sequence, and one for the one to three bytes of a truncated prefix of a valid sequence (which the cut makes at its edge; a one-byte prefix is counted exactly), so its
 *  three-byte count could cover a file longer than the head. The odd case errs closed: only a whole file holding a real U+FFFD
 *  (three bytes) or a truncated prefix (two or three bytes as one U+FFFD) whose frontmatter closes on its last line with no line
 *  break after it, or that holds at most blank text and the head of an opening line before that U+FFFD, its last character, or that
 *  holds one line of dashes with one in it, reads as cut, and is refused; any other invalid byte is counted exactly. A lone surrogate, which no decoder writes, counts as one byte too,
 *  so no text a tree holds is ever counted past the bytes it can stand for. Called by `frontmatterEvents` alone, so it covers both of
 *  that reader's callers (`buildPlugin`'s carriers and `buildWrapped`'s skill). */
function carriedBytesAtLeast(raw: string): number {
  let n = 0;
  for (const ch of raw) {
    const c = ch.codePointAt(0)!;
    n += c === 0xfffd || (c >= 0xd800 && c <= 0xdfff) ? 1 : utf8CodePointBytes(c);
  }
  return n;
}

/** The hook events the frontmatter of the package's carriers declares (`isCarrier` picks them: every `SKILL.md` under `skills/`,
 *  a root `SKILL.md`, every `.md` under `agents/` and `commands/`, at any depth): the keys one level under a top-level `hooks:`. The tree carries the
 *  first 4 KiB of the file; a file whose text is absent or holds a NUL (not UTF-8 text), whose first line looks like the start of a
 *  frontmatter in a form this check does not read (`OTHER_OPENER`, unless the file holds nothing but one line of four or more dashes, or a
 *  `---` that a blank follows; blanks, blank lines and marks before that line are looked past), that has no frontmatter and may name hooks
 *  anywhere in the text carried (`MAY_NAME_HOOKS`), whose text is cut short of its file and holds one line at most, whose frontmatter opens
 *  and does not close within it (a close on the last line of a text cut short of its file does not count) or holds no text but comments
 *  before its close, whose YAML `refuseUnreadYaml` does not read, or whose `hooks:` has no child name this reads is refused.
 *  A known limit: in a longer file with no frontmatter, a name that stands past the text carried, or that its end splits, is not seen. */
function frontmatterEvents(tree: KitTree, s: Scope, isCarrier: (rel: string) => boolean): string[] {
  const out: string[] = [];
  for (const [rel, e] of s.files) {
    if (!isCarrier(rel)) continue;
    const path = fullPath(s, rel);
    if (e.kind === 'link') throw unreadable(`${path} is a link`);
    const raw = tree.texts.get(path);
    if (raw === undefined) throw unreadable(`${path} could not be read`);
    // The box decodes the head as UTF-8. A carrier in another encoding (UTF-16 or UTF-32, with a mark or without) then reads as
    // text whose ASCII is NUL-separated, so its `---` would not match and it would be skipped as having no frontmatter, though a
    // reader that decodes it could load its hooks. A text holding a NUL is not one this check reads: refuse it, never skip it
    // (D-9954, fix round 7). That refuses every UTF-32 head and every UTF-16 head with an ASCII character in it, a `---` at the top
    // among them, but not a UTF-16 head whose every code unit is free of a zero byte (filler such as a mark then U+2003s before
    // the frontmatter): that residual is accepted and tracked as kit-check-utf16-filler-1.
    if (raw.includes('\0')) throw unreadable(`${path} holds a NUL, so it is not UTF-8 text this check reads`);
    // A byte-order mark is no part of the text; a line break this check does not split on (a lone CR, NEL, LS, PS) is one to some
    // YAML loaders, so a text holding one could hide a key from the lines read here. The one `\r` that may end the text is the
    // first half of a CRLF pair that the 4 KiB cut split, so it is not a lone CR.
    const text = raw.startsWith('\uFEFF') ? raw.slice(1) : raw;
    if (/\r(?!\n)|[\u0085\u2028\u2029]/.test(text.endsWith('\r') ? text.slice(0, -1) : text)) throw unreadable(`${path} holds a line break this check does not read`);
    const lines = text.split('\n').map((l) => l.replace(/\r$/, ''));
    const cut = e.bytes > carriedBytesAtLeast(raw);
    if (lines[0]?.trimEnd() !== '---') {
      // A `---` line that only whitespace, a second byte-order mark or blank lines come before is a frontmatter to a looser reader,
      // and this reader would skip it: refuse rather than show a package with fewer hooks than it brings. Its first line is judged
      // as this reader judges line 1 (`trimEnd`), so no whitespace after the `---` makes it a line this rule passes over.
      const lead = text.replace(BEFORE_OPENER, '');
      const opener = lead.split('\n')[0]!;
      if (opener.trimEnd() === '---') throw unreadable(`${path} holds a frontmatter that something comes before`);
      // The same filler run past the 4 KiB cut leaves nothing (or one line, or the U+FFFD of a character the cut split) after it in the
      // carried text, so what that line may open is not in the text at all: refuse a cut text that holds nothing else, whatever the
      // line is (D-9954, fix round 7). Blanks after it are trimmed as line 1's are, so `--- ` then a split character hides nothing either.
      if (cut && !lead.replace(/\uFFFD$/, '').trimEnd().includes('\n')) throw unreadable(`${path} holds only blank text, or one line among it, within the text carried, and the file may run on past it`);
      // This check reads none of these. A line of dashes alone that is all the file holds opens nothing.
      if (OTHER_OPENER.test(opener) && !/^-+\s*$/.test(lead)) throw unreadable(`${path} starts with a line that looks like the start of a frontmatter this check does not read`);
      // A list of opening lines is never whole, so what the text says decides the rest: one that may name hooks is refused, wherever it does.
      if (MAY_NAME_HOOKS.test(text)) throw unreadable(`${path} has no frontmatter this check reads, and its text names hooks`);
      continue;
    }
    // Readers differ on an opening line that anything but its line break follows, so only the exact one is read.
    if (lines[0] !== '---') throw unreadable(`the first line of ${path} has a blank after its ---: remove what comes after the dashes`);
    const end = lines.findIndex((l, i) => i > 0 && l.trimEnd() === '---');
    // Never closed within the carried text: nothing can be said of its hooks (padding past the cut must not hide one). When the
    // file holds more bytes than the text carried, a close on the last carried line may be the head of a longer line (`---xyz`),
    // so it counts as not closed; a close a line break follows in the text is a whole line and counts (D-9954, fix round 6).
    if (end < 0 || (cut && end === lines.length - 1)) throw unreadable(`the frontmatter of ${path} does not close within the text carried`);
    // The close is judged by `trimEnd`, but a loader whose close allows only spaces and tabs after the `---` reads on past one that
    // other whitespace follows (a no-break space, an em space, a mark), so the frontmatter it reads may hold a `hooks:` this check
    // never sees: refuse such a close (D-9954, fix round 8).
    if (!/^---[ \t]*$/.test(lines[end]!)) throw unreadable(`the frontmatter of ${path} closes on a --- line with whitespace after it this check does not read`);
    const fm = lines.slice(1, end);
    // A loader may need a line of text before the close, take the close of a frontmatter that holds none for that line, and read on to a
    // later `---`. Which cut the real loader makes is not measured, so such a frontmatter is refused; a comment
    // is no text here.
    if (fm.every((l) => /^\s*(?:#|$)/.test(l))) throw unreadable(`the frontmatter of ${path} holds no text before its close`);
    refuseUnreadYaml(fm, path);
    fm.forEach((line, at) => {
      if (!HOOKS_KEY.test(line)) return;
      if (line.replace(HOOKS_KEY, '').replace(/#.*$/, '').trim() !== '') throw unreadable(`the hooks of ${path} are in a form this check does not read`);
      let indent: number | null = null;
      const names: string[] = [];
      for (const l of fm.slice(at + 1)) {
        const t = l.trimStart();
        if (t === '' || t.startsWith('#')) continue;
        const ind = l.length - t.length;
        if (ind === 0) break;
        indent ??= ind;
        if (ind < indent) throw unreadable(`the hooks of ${path} are indented in a form this check does not read`);
        if (ind !== indent) continue;
        // A line at the child indent must be an event key this check reads.
        const m = KEY_CAPTURE.exec(t);
        const name = m === null ? null : (m[1] ?? m[2] ?? m[3]!);
        if (name === null || name === '' || CONTROL_CHARS.test(name)) throw unreadable(`the hooks of ${path} hold "${t.slice(0, 40)}", which is not an event key this check reads`);
        names.push(name);
      }
      if (names.length === 0) throw unreadable(`the hooks of ${path} name no event this check can read`);
      out.push(...names);
    });
  }
  return out;
}

/** What a reader may trim before it looks for an opening line: whitespace (`\s` holds the byte-order mark) and the separator controls. */
// eslint-disable-next-line no-control-regex
const BEFORE_OPENER = /^[\s\u001c-\u001f]+/;
/** A line that starts as a common frontmatter does, whatever follows. A brace counts only as JSON opens, before a quoted name or the end of
 *  the line, so `{name}` and `{{ x }}` do not. It is no list of every form: `MAY_NAME_HOOKS` judges a text whose first line it passes. */
const OTHER_OPENER = /^(?:---|\+\+\+|;;;|= (?:yaml|toml|json) =|\{\s*(?:"|$))/i;
/** The word `hooks` in any case (`u` folds the letters a reader may lower to `k` or `s`), or a double-quoted name that may spell it with
 *  an escape: after the quote and the letters of the word before it, a backslash with the code of one of its letters, or with a line break;
 *  or a YAML tag written out, or the directive that renames one, which may have a reader decode the name from other text. */
const MAY_NAME_HOOKS = /\bhooks\b|"(?:h(?:o(?:ok?)?)?)?\\(?:(?:x|u00|U000000)(?:[46][8bf]|[57]3)|(?:u|U0000)(?:212a|017f)|\r?\n)|!(?:!\S|<)|%TAG\s/iu;

/** The top-level key `hooks`, plain or quoted, with optional spaces before the colon. */
const HOOKS_KEY = /^(?:hooks|"hooks"|'hooks')[ \t]*:/;

/** A top-level key this check reads: plain (`[A-Za-z0-9_.-]+`) or single- or double-quoted with no backslash and no doubled quote
 *  inside, then optional spaces and the colon. */
const TOP_KEY = /^(?:[A-Za-z0-9_.-]+|'[^'\\]*'|"[^"\\]*")[ \t]*:/;
/** The same key forms, capturing the plain, single-quoted and double-quoted name. */
const KEY_CAPTURE = /^(?:([A-Za-z0-9_.-]+)|'([^'\\]*)'|"([^"\\]*)")[ \t]*:/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/** Fail closed on YAML this check does not parse (`shared/` imports no YAML reader), so a hook never hides from the confirm
 *  screen behind another spelling of its key. A positive whitelist: every column-0 line that is not blank or a comment must be a
 *  key `TOP_KEY` reads, or a `- ` block-sequence item of the top-level key just above it when that key has an empty value (never
 *  under `hooks:`); the first content line must not be indented (a uniformly indented mapping would hide `hooks:`); and no line,
 *  at any indent, starts with `?`, `<<` (after one quote or none), an anchor `&`, an alias `*`, a tag `!`, a flow opener `{` or `[`, or a
 *  `:` that a space, a tab or the end of the line follows (a loader may read a key there, even deeper than a plain value; a line of block
 *  text that starts so is refused too).
 *  A line that merely mentions the word hooks in its value is clean. No line's leading whitespace may be anything but spaces: a tab, a no-break space,
 *  an ideographic or em space, a form feed or a mark is indentation to `trimStart`, but a loader may read the line as a top-level
 *  key, so a `hooks:` led by one would be neither refused nor read (D-9954, fix round 8).
 *  A quoted or flow value is followed from line to line (kit-check-open-values-1): only spaces, or a space and a comment, may come
 *  after its close (`MORE_GROUPS` is the one exception), or a loader could read a key there; every line it runs on to is indented deeper
 *  than the line that opened it (or as deep, for a value on a line of its own), or the hooks walk would take that line for the end of its block; and it closes before
 *  the frontmatter does. No value may start with `? ` or `: `, and no value or flow item with an anchor or a tag: a frontmatter with no
 *  anchor has no alias that works, so a value that starts with `*` names nothing and a loader stops at it; this check reads it in the
 *  forms `STAR_VALUE` names (a flow item that starts with one is refused).
 *  All this is about loaders that stop at an error, as they do by default: one told to carry on past its errors may read more. */
function refuseUnreadYaml(fm: readonly string[], path: string): void {
  const refuse = (line: string): Refuse => unreadable(`the frontmatter of ${path} holds "${line.trim().slice(0, 40)}", a form this check does not read`);
  let first = true;
  let listOwner = false; // the last top-level key has an empty value, so a column-0 `- ` item is its own
  let open: OpenValue | null = null; // the quoted or flow value no line has closed yet
  let opener = ''; // the line that opened it
  let past = Infinity; // the last value runs on over lines indented deeper than this; in a plain one or a block scalar a quote opens nothing
  for (const l of fm) {
    if (/[^ ]/.test(/^\s*/.exec(l)![0])) throw unreadable(`the frontmatter of ${path} has a line indented with something other than spaces`);
    const t = l.trimStart();
    if (t === '' || (open === null && t.startsWith('#'))) continue;
    const indent = l.length - t.length;
    const col0 = indent === 0;
    if (first && !col0) throw refuse(l);
    first = false;
    if (t.startsWith('?') || /^:(?:[ \t]|$)/.test(t) || /^['"]?<</.test(t) || /^[&*!{[]/.test(t)) throw refuse(l);
    if (open !== null) {
      if (indent <= past) throw refuse(l);
      const end = readOn(l, indent, open);
      if (end === 'unread' || (end !== 'open' && !AFTER_VALUE.test(l.slice(end)))) throw refuse(l);
      if (end !== 'open') { open = null; past = Infinity; }
    } else if (indent <= past) {
      const left = readLine(l, indent);
      if (left === 'unread') throw refuse(l);
      ({ open, past } = left);
      opener = l;
    }
    if (!col0) continue;
    if (/^-(?:[ \t]|$)/.test(l)) {
      if (!listOwner) throw refuse(l);
      continue;
    }
    const key = TOP_KEY.exec(l);
    if (key === null) throw refuse(l);
    listOwner = !HOOKS_KEY.test(l) && l.slice(key[0].length).replace(/#.*$/, '').trim() === '';
  }
  if (open !== null) throw refuse(opener);
}

/** A quoted or flow value not closed yet: the quote it is in, the brackets that close it (innermost last), and, inside a bracket,
 *  whether the next character starts an item, runs on in a plain one, or follows a finished one. */
interface OpenValue { quote: '"' | "'" | null; closers: string[]; at: 'start' | 'plain' | 'done' }
/** What may come after a value's closing quote or bracket: spaces, or a space and a comment. */
const AFTER_VALUE = /^[ \t]*(?:$|(?<=[ \t])#)/;
/** The bracket groups that may stand between a bracketed value of one line and that (`argument-hint: [file] [options]`): each closes
 *  on the line and holds plain words only, so no quote, bracket, comma, colon, `?`, `#`, anchor, alias or tag in one can hide a key. */
const MORE_GROUPS = /^(?: +\[[\w <>|.-]*\])*/;
/** A value that starts with `*` and is read, such as `*.md, *.ts`: the rest of its line holds no `:` and no `?`, so no key, or only a
 *  comment follows a first word that holds neither. */
const STAR_VALUE = /^(?:[^:?]*|[^\s:?]*[ \t]+#.*)$/;
const isBlankAt = (l: string, i: number): boolean => i >= l.length || l[i] === ' ' || l[i] === '\t';

/** Reads `v` on from `l[i]`: the place after its close, `open` when the line ends first, or `unread` for a flow value in a form this
 *  check does not read. A quote opens only where an item starts, so one inside a plain item is a character of it. */
function readOn(l: string, i: number, v: OpenValue): number | 'open' | 'unread' {
  for (; i < l.length; i += 1) {
    const c = l[i]!;
    if (v.quote !== null) {
      if (v.quote === '"' && c === '\\') i += 1;
      else if (c === v.quote) {
        if (c === "'" && l[i + 1] === "'") { i += 1; continue; }
        v.quote = null;
        v.at = 'done';
        if (v.closers.length === 0) return i + 1;
      }
    } else if (c === ' ' || c === '\t') continue;
    else if (c === '#' && isBlankAt(l, i - 1)) return 'open';
    else if (c === ']' || c === '}') {
      if (v.closers.pop() !== c) return 'unread';
      v.at = 'done';
      if (v.closers.length === 0) return i + 1;
    } else if (c === ',') v.at = 'start';
    else if (c === ':' && (v.at === 'done' || isBlankAt(l, i + 1))) v.at = 'start';
    else if (v.at === 'done') return 'unread';
    else if (c === '[' || c === '{') {
      v.closers.push(c === '[' ? ']' : '}');
      v.at = 'start';
    } else if (v.at === 'start') {
      if (c === '"' || c === "'") v.quote = c;
      else if (/[&*!?:#]/.test(c)) return 'unread';
      else v.at = 'plain';
    }
  }
  return 'open';
}

/** Reads one line from its first character, past each `- ` and one key, to the value it holds. `open` is a quoted or flow value the
 *  line does not close; `past` is the column its further lines, or those of a plain value or a block scalar, are indented past
 *  (`Infinity` for a line with no value, a finished quoted or flow value and one that starts with `*`: the next line is read afresh);
 *  `unread` is a line in a form this check does not read. */
function readLine(l: string, i: number): { open: OpenValue | null; past: number } | 'unread' {
  const indent = i;
  const finished = { open: null, past: Infinity };
  let column = i - 1; // of the key or the `- ` the value belongs to; a value on a line of its own belongs to one further left
  let keyed = false;
  for (;;) {
    while (l[i] === ' ' || l[i] === '\t') i += 1;
    const c = l[i];
    if (c === undefined || c === '#') return finished;
    if (c === '&' || c === '!' || ((c === '?' || c === ':') && isBlankAt(l, i + 1))) return 'unread';
    if (c === '*') return STAR_VALUE.test(l.slice(i)) ? finished : 'unread';
    if (c === '-' && isBlankAt(l, i + 1)) {
      column = i;
      keyed = false;
      i += 1;
    } else if (/["'[{]/.test(c)) {
      const v: OpenValue = { quote: null, closers: [], at: 'start' };
      const end = readOn(l, i, v);
      if (end === 'unread') return end;
      if (end === 'open') return { open: v, past: Math.min(column, indent) };
      const colon = keyed ? null : /^[ \t]*:(?=[ \t]|$)/.exec(l.slice(end));
      if (colon === null) return AFTER_VALUE.test(c === '[' ? l.slice(end).replace(MORE_GROUPS, '') : l.slice(end)) ? finished : 'unread';
      column = i;
      keyed = true;
      i = end + colon[0].length;
    } else {
      const key = keyed ? null : /^(?:(?![ \t]#).)*?:(?=[ \t]|$)/.exec(l.slice(i));
      if (key === null) return { open: null, past: column };
      column = i;
      keyed = true;
      i += key[0].length;
    }
  }
}

/** THE ONE DECIDER of a link's target, and the mirror of what the pull refuses (`ccd/testbox-kit-pull#_tba_kit_members_ok`, its
 *  link arm, and `_tba_kit_tree_ok`): `depth` is how many directories the link sits below its package's root (`skills/x` is 1).
 *  The reason a target is refused, or null when the pull would place it. A target is refused when it is empty, absolute, holds an
 *  empty segment (`//`), a backslash, a control character or " -> " (the listing is one line per entry), climbs with a `..` after a
 *  named segment (the walk cannot see what a link in between does), or climbs past its package's root. `server/test/kitLinkTargets.ts`
 *  is the table both this check's suite and the pull's suite run (D-9960). */
export function linkTargetRefusal(depth: number, target: string): string | null {
  if (target === '') return 'has no target';
  if (target.startsWith('/')) return 'points at an absolute path';
  if (target.includes('//')) return 'has an empty segment in its target';
  if (target.includes('\\')) return 'holds a backslash in its target, which the store cannot place';
  if (CONTROL_CHARS.test(target)) return 'holds a control character in its target';
  if (target.includes(' -> ')) return 'holds " -> " in its target, which the store cannot place';
  let up = 0; let seen = false;
  for (const seg of target.split('/')) {
    if (seg === '..') {
      if (seen) return 'climbs after descending';
      up += 1;
    } else if (seg !== '.' && seg !== '') seen = true;
  }
  return up > depth ? 'points outside the package' : null;
}

/** Claude Code's plugin default locations, pinned once (the plugins reference, https://code.claude.com/docs/en/plugins-reference.md:
 *  "Standard layout" and "How each key combines with its default location"). A directory here is read, in whole, from the plugin's
 *  root; a file is read at its name. A manifest key sets how it combines with its default:
 *  - merge: `hooks` (hooks/hooks.json), `mcpServers` (.mcp.json) and `lspServers` (.lsp.json) join their default file;
 *  - add: `skills` adds to skills/ (a root SKILL.md is a skill only when there is no skills/ and no `skills` key, yet the check
 *    always reads and lists one that is present: no key travels with a marketplace entry's placed files, D-9997);
 *  - replace: `commands`, `agents`, `outputStyles`, `workflows`, `experimental.themes` and `experimental.monitors` take the place of
 *    commands/, agents/, output-styles/, workflows/, themes/ and monitors/monitors.json (a top-level `themes` or `monitors` key
 *    still loads, and replaces alike). `bin/` is put on the Bash PATH while the plugin is enabled. */
const PLUGIN_DEFAULT_DIRS: readonly string[] = [
  '.claude-plugin', 'skills', 'commands', 'agents', 'hooks', 'output-styles', 'workflows', 'themes', 'monitors', 'bin',
];
const PLUGIN_DEFAULT_FILES: readonly string[] = ['.mcp.json', '.lsp.json', 'SKILL.md'];
const DEFAULT_MONITORS = 'monitors/monitors.json';
/** The root entries a plugin may hold that Claude Code loads nothing from, beside the defaults above, `flows/` (the package's
 *  templates) and whatever a manifest names: these prefixes (case as written) and git's own two dotfiles. Every other root entry is
 *  one the check does not know, listed in `parts.unknownEntries` and stored unmeasured (D-9980): the table above is hand-kept, so
 *  an entry it misses (a root `settings.json`, which Claude Code loads) is shown and fails closed rather than passing unread. */
const INERT_ROOT_PREFIXES: readonly string[] = ['README', 'LICENSE', 'LICENCE', 'CHANGELOG', 'NOTICE'];
const INERT_ROOT_FILES: readonly string[] = ['.gitignore', '.gitattributes'];
/** The root names Claude Code loads by name from a plugin's root and the check never reads (a root `settings.json` can make Claude
 *  Code run a command and choose an agent; a root `CLAUDE.md`): always listed in `parts.unknownEntries`, whatever a manifest names
 *  and whatever the tables above hold, so a manifest key naming one (`"outputStyles": "./settings.json"`) can never make it known
 *  (D-9980, the security review of fix round 3). A root entry is matched against them through `rootNameFold`, on both sides
 *  (`Settings.json`, `claude.md`, `ſettings.json` with U+017F), and listed under its own name as written; the other known-entry
 *  rules keep their case (follow-up kit-check-case-1). */
const ALWAYS_LISTED_ROOT_NAMES: readonly string[] = ['settings.json', 'CLAUDE.md'];
/** The one fold the always-listed names are compared through: NFKC, then upper case, then lower case, so a Unicode fold a
 *  case-folding filesystem applies (U+017F long s to `s`) is applied here too. For `ALWAYS_LISTED_ROOT_NAMES` only, here and in the
 *  confirm screen's words (`pwa/src/kit/kitInstallWords.ts#unreadLineOf`), which pick the settings line out of the entries listed through it. */
export const rootNameFold = (s: string): string => s.normalize('NFKC').toUpperCase().toLowerCase();
/** The manifest keys that may name a path in the package (inline objects name none). */
const PATH_NAMING_KEYS: readonly string[] = [
  'skills', 'agents', 'commands', 'outputStyles', 'workflows', 'themes', 'hooks', 'mcpServers', 'lspServers', 'monitors',
];
/** The keys that REPLACE their default location (the rest of the table above merges or adds). `outputStyles`, `workflows` and
 *  `themes` replace `output-styles/`, `workflows/` and `themes/`; they are named, never read. */
const NAMED_LOCATIONS: readonly { key: 'outputStyles' | 'workflows' | 'themes'; dir: string }[] = [
  { key: 'outputStyles', dir: 'output-styles' }, { key: 'workflows', dir: 'workflows' }, { key: 'themes', dir: 'themes' },
];

/** A link at `rel`, or at any directory on the way to it, is refused where the check reads `rel`: the tree reader records a link as
 *  one entry and never walks it, so what is behind it would be loaded by Claude Code and shown by no one. */
function refuseLinkOn(s: Scope, rel: string): void {
  const segs = rel.split('/');
  for (let i = 1; i <= segs.length; i++) {
    const at = segs.slice(0, i).join('/');
    if (s.files.get(at)?.kind === 'link') throw unreadable(`${fullPath(s, at)} is a link, at or on the way to ${fullPath(s, rel)}, which the check reads`);
  }
}

/** A link at a default location of a plugin, or under a default directory, at any depth. */
function refuseDefaultLinks(s: Scope): void {
  for (const [rel, e] of s.files) {
    if (e.kind !== 'link') continue;
    if (PLUGIN_DEFAULT_FILES.includes(rel) || PLUGIN_DEFAULT_DIRS.includes(rel.split('/')[0]!)) {
      throw unreadable(`${fullPath(s, rel)} is a link at a place Claude Code loads from a plugin, which the check does not follow`);
    }
  }
}

/** A link of the package must stay inside it, by the one decider above (`linkTargetRefusal`), and a name the pull refuses fails
 *  here, never after Confirm. */
function checkLinks(s: Scope): void {
  for (const [rel, e] of s.files) {
    // The pull refuses a backslash or a control character in any name or link target and a link whose name or target holds " -> "
    // (its listing is one line per entry, `ccd/testbox-kit-pull#_tba_kit_members_ok`).
    if (rel.includes('\\') || (e.target ?? '').includes('\\')) throw new Refuse('unholdable', `the name ${fullPath(s, rel)} holds a backslash, which the store cannot place`);
    if (CONTROL_CHARS.test(rel)) throw new Refuse('unholdable', `the name ${fullPath(s, rel)} holds a control character, which the store cannot place`);
    if (e.kind === 'link' && (rel.includes(' -> ') || (e.target ?? '').includes(' -> '))) throw new Refuse('unholdable', `the link ${fullPath(s, rel)} holds " -> " in its name or its target, which the store cannot place`);
    if (e.kind !== 'link') continue;
    const path = fullPath(s, rel);
    const t = e.target ?? '';
    // A target may not pass through another link either (a chain of links could lead out of the package); named first, as it names the link.
    const stack = rel.split('/').slice(0, -1);
    for (const seg of t.split('/')) {
      if (seg === '' || seg === '.') continue;
      const here = stack.join('/');
      if (here !== '' && s.files.get(here)?.kind === 'link') throw new Refuse('unholdable', `the link ${path} passes through the link ${fullPath(s, here)}`);
      if (seg !== '..') stack.push(seg); else if (stack.length > 0) stack.pop();
    }
    const why = linkTargetRefusal(rel.split('/').length - 1, t);
    if (why !== null) throw new Refuse('unholdable', `the link ${path} ${why}`);
  }
}

/** The names a directory's direct children carry: `<dir>/<name><ext>` as `<name>` (or `<name>/<leaf>` when `leaf` is given). */
function childNames(s: Scope, dir: string, ext: string, leaf: string | null): string[] {
  const out: string[] = [];
  for (const [rel, e] of s.files) {
    if (e.kind !== 'file' || !rel.startsWith(`${dir}/`)) continue;
    const rest = rel.slice(dir.length + 1).split('/');
    // A carrier's name is matched without regard to case (`skill.md`, `x.MD`): a file the check reads is a part it lists.
    if (leaf === null) {
      if (rest.length === 1 && rest[0]!.toLowerCase().endsWith(ext) && rest[0]!.length > ext.length) out.push(rest[0]!.slice(0, -ext.length));
    } else if (rest.length === 2 && rest[1]!.toLowerCase() === leaf.toLowerCase()) out.push(rest[0]!);
  }
  return sortedUnique(out);
}

/** Executable regular files, and every regular file or link under `scripts/` or `bin/`, by path relative to the scope. */
function scriptsOf(s: Scope): string[] {
  const out: string[] = [];
  for (const [rel, e] of s.files) {
    const inDir = rel.startsWith('scripts/') || rel.startsWith('bin/');
    if ((e.kind === 'file' && (e.exec || inDir)) || (e.kind === 'link' && inDir)) out.push(rel);
  }
  return sortedUnique(out);
}

/** The plugin root's entries the check does not know (D-9980), by name, a folder without its trailing slash: every name of
 *  `ALWAYS_LISTED_ROOT_NAMES`, and any other entry that is neither a default
 *  location (a directory of `PLUGIN_DEFAULT_DIRS` or `flows`, a file of `PLUGIN_DEFAULT_FILES`), nor the first segment of a path a
 *  manifest key names (resolved as the check resolves it), nor an inert name. Run after every key has been read, so a path a key
 *  names has already passed `resolveRel`. The tree reader never walks `.git` (`agent/src/testbox/kitFetch.ts#KIT_WALK_EXCLUDE`),
 *  and git tracks no `.git` below it, so no `.git` entry reaches this. */
function unknownRootEntries(s: Scope, declared: readonly Record<string, unknown>[]): string[] {
  const named = new Set<string>();
  for (const d of declared) {
    for (const key of PATH_NAMING_KEYS) {
      for (const p of pathListOf(d[key]) ?? []) named.add(resolveRel(p, key).split('/')[0]!);
    }
  }
  const out: string[] = [];
  for (const rel of s.files.keys()) {
    const cut = rel.indexOf('/');
    const name = cut < 0 ? rel : rel.slice(0, cut);
    const known = cut < 0 ? PLUGIN_DEFAULT_FILES.includes(name) : PLUGIN_DEFAULT_DIRS.includes(name) || name === 'flows';
    // Through the one fold (a filesystem that folds case loads `Settings.json` or `ſettings.json` as settings.json), listed under
    // its own name as written.
    if (ALWAYS_LISTED_ROOT_NAMES.some((n) => rootNameFold(n) === rootNameFold(name))) { out.push(name); continue; }
    if (known || named.has(name) || INERT_ROOT_FILES.includes(name) || INERT_ROOT_PREFIXES.some((x) => name.startsWith(x))) continue;
    out.push(name);
  }
  return sortedUnique(out);
}

function totals(s: Scope): { bytes: number; files: number } {
  let bytes = 0; let files = 0;
  for (const e of s.files.values()) {
    files += 1;
    if (e.kind === 'file') bytes += e.bytes;
  }
  return { bytes, files };
}

interface Built { pkg: KitCheckedPackage; root: string; truncated: boolean }

/** The manifest keys this check reads or ignores by design; any other key is listed in the package's `parts.unreadKeys` (the
 *  confirm screen warns on a non-empty list), and refused `unholdable` on two grounds: here, when the screen cannot show a
 *  key's name (`refuseUnshowable`), and on the box, when the list holds more than `KIT_CHECK_LIMITS.partNames` names, which
 *  the check reader (`readKitCheck`, `shared/kitInstall.ts`) refuses. The result's `detail` no longer names them: one place
 *  holds the fact. */
const MANIFEST_KEYS: readonly string[] = [
  'name', 'version', 'description', 'author', 'homepage', 'repository', 'license', 'keywords', 'skills', 'agents', 'commands', 'hooks', 'mcpServers',
  'lspServers', 'outputStyles', 'workflows', 'themes', 'monitors', 'experimental',
];
/** The keys of `experimental` this check reads (`experimental.themes` and `experimental.monitors` replace like the top-level keys). */
const EXPERIMENTAL_KEYS: readonly string[] = ['themes', 'monitors'];

/** A declarer with `experimental.themes` and `experimental.monitors` read as the top-level keys they replace alike. */
function liftExperimental(d: Record<string, unknown>): Record<string, unknown> {
  const x = d['experimental'];
  if (x === undefined) return d;
  if (!isObj(x)) throw unreadable(`the manifest's experimental is not an object`);
  const out = { ...d };
  for (const k of EXPERIMENTAL_KEYS) {
    if (x[k] === undefined) continue;
    if (out[k] !== undefined) throw unreadable(`the manifest names ${k} both at the top level and in experimental`);
    out[k] = x[k];
  }
  return out;
}
/** A carrier file by name, without regard to case: a `SKILL.md` (at any depth, or the whole path) and any `.md`. */
const SKILL_FILE_RE = /(?:^|\/)SKILL\.md$/i;
const MD_FILE_RE = /\.md$/i;
/** What a marketplace entry that stands for a plugin carries beside the manifest keys. */
const ENTRY_KEYS: readonly string[] = ['source', 'strict', 'category', 'tags'];

/** A replacing key (`roots` is what it names; null when the key is absent) leaves its default directory unread. Anything in the
 *  directory that the key does not also name would be shown by no one, so it is refused, the directory named. */
function refuseReplacedDir(s: Scope, key: string, dir: string, roots: readonly string[] | null): void {
  if (roots === null) return;
  for (const k of s.files.keys()) {
    if (k.startsWith(`${dir}/`) && !roots.some((r) => k === r || k.startsWith(`${r}/`))) {
      throw unreadable(`the manifest's ${key} replaces ${fullPath(s, dir)}/, which still holds ${fullPath(s, k)}`);
    }
  }
}

/** The manifest keys that take a path or a list of paths: the first three are read for what they carry, the last three are named. */
type PathKey = 'skills' | 'agents' | 'commands' | 'outputStyles' | 'workflows' | 'themes';
/** A path string or a list of path strings, or null for any other form. */
const pathListOf = (v: unknown): string[] | null =>
  typeof v === 'string' ? [v] : Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : null;

/** The places a manifest's `skills`, `agents`, `commands`, `outputStyles`, `workflows` or `themes` name, as paths in the package: a
 *  path string or a list of them, each a file or directory the package holds, with no link at or under it. Any other form is refused. */
function customPaths(s: Scope, declarers: readonly Record<string, unknown>[], key: PathKey): string[] {
  const out: string[] = [];
  for (const d of declarers) {
    const v = d[key];
    if (v === undefined) continue;
    const paths = pathListOf(v);
    if (paths === null) throw unreadable(`the manifest's ${key} is in a form this check does not read`);
    for (const p of paths) {
      const rel = resolveRel(p, key);
      refuseLinkOn(s, rel);
      for (const [k, x] of s.files) if (x.kind === 'link' && k.startsWith(`${rel}/`)) throw unreadable(`${fullPath(s, k)} is a link under ${fullPath(s, rel)}, which the manifest's ${key} names`);
      const e = s.files.get(rel);
      if (e === undefined && ![...s.files.keys()].some((k) => k.startsWith(`${rel}/`))) throw unreadable(`the manifest's ${key} names ${p}, which the package does not hold`);
      // A file named directly is read as a carrier: a SKILL.md for skills, a .md for agents and commands. Any other file would be
      // named as a part and never read for its hooks.
      if (e !== undefined && (key === 'skills' || key === 'agents' || key === 'commands') && !(key === 'skills' ? SKILL_FILE_RE : MD_FILE_RE).test(rel)) throw unreadable(`the manifest's ${key} names ${p}, a file this check does not read as ${key === 'skills' ? 'a SKILL.md' : 'a .md file'}`);
      out.push(rel);
    }
  }
  return sortedUnique(out);
}

/** The skill names at a custom path: the path itself when it holds a `SKILL.md` (or is one), and each direct child directory that does. */
function skillNamesAt(s: Scope, rel: string, plugin: string): string[] {
  const last = (p: string): string => p.slice(p.lastIndexOf('/') + 1);
  const out = childNames(s, rel, '', 'SKILL.md');
  if (childNames(s, rel, '.md', null).some((n) => n.toLowerCase() === 'skill')) out.push(last(rel));
  if (SKILL_FILE_RE.test(rel) && isFileIn(s, rel)) out.push(!rel.includes('/') ? plugin : last(rel.slice(0, -'/SKILL.md'.length)));
  return out;
}

/** The agent or command names at a custom path: the file itself, or each direct `.md` child of the directory. */
function mdNamesAt(s: Scope, rel: string): string[] {
  const out = childNames(s, rel, '.md', null);
  if (MD_FILE_RE.test(rel) && isFileIn(s, rel)) out.push(rel.slice(rel.lastIndexOf('/') + 1, -'.md'.length));
  return out;
}

function holdableName(plugin: string, sourceName: string, version: string): string {
  const name = `${plugin}@${sourceName}`;
  if (!KIT_PLUGIN_NAME_RE.test(plugin)) throw new Refuse('unholdable', `the plugin name "${plugin}" is outside the store's name rules`);
  if (!isKitStoreHoldable(name, version)) throw new Refuse('unholdable', `"${name}" at version ${version} is outside the store's rules`);
  return name;
}

/** A plugin: the parts its tree and its manifest (the plugin manifest, or the marketplace entry that stands for one) name. */
function buildPlugin(
  tree: KitTree, s: Scope, plugin: string, sourceName: string, version: string, declarers: readonly Record<string, unknown>[],
  entryAt: number | null = null,
): Built {
  const name = holdableName(plugin, sourceName, version);
  checkLinks(s);
  refuseDefaultLinks(s);
  // What Claude Code loads, by the table above: `experimental.themes` and `.monitors` read as the keys they replace, and a key that
  // replaces its default location leaves that location unread (and unshown), while one that merges or adds keeps both.
  const declared = declarers.map(liftExperimental);
  const replaced = (key: string): boolean => declared.some((d) => d[key] !== undefined);
  // Where the manifest sends skills, agents and commands, besides `skills/`, `agents/` and `commands/` (which `agents` and `commands` replace).
  const custom = { skills: customPaths(s, declared, 'skills'), agents: customPaths(s, declared, 'agents'), commands: customPaths(s, declared, 'commands') };
  const under = (roots: readonly string[], rel: string): boolean => roots.some((r) => rel === r || rel.startsWith(`${r}/`));
  // Fail closed: a key that replaces a default directory leaves it unread, so content left there that the key does not also name is refused.
  refuseReplacedDir(s, 'agents', 'agents', replaced('agents') ? custom.agents : null);
  refuseReplacedDir(s, 'commands', 'commands', replaced('commands') ? custom.commands : null);
  // A root SKILL.md is a skill of the plugin only when there is no skills/ and no `skills` key, but the box places the files as they
  // are and writes no manifest for a marketplace entry, so a key that stood for it does not travel with it: once placed it can be
  // live. So a root SKILL.md that is present is always a hook carrier (unreadable: refused, as every carrier is), and is listed as
  // another place unless a `skills` key names it, which lists it as a skill (D-9997).
  const rootSkill = isFileIn(s, 'SKILL.md');
  const hookEvents = sortedUnique([
    ...declaredNames(tree, s, 'hooks', 'hooks/hooks.json', declared),
    ...frontmatterEvents(tree, s, (rel) =>
      /^skills\/(?:[^/]+\/)*SKILL\.md$/i.test(rel) || (rootSkill && rel === 'SKILL.md')
      || (!replaced('agents') && /^agents\/(?:[^/]+\/)*[^/]+\.md$/i.test(rel)) || (!replaced('commands') && /^commands\/(?:[^/]+\/)*[^/]+\.md$/i.test(rel))
      || (under(custom.skills, rel) && SKILL_FILE_RE.test(rel)) || (under([...custom.agents, ...custom.commands], rel) && MD_FILE_RE.test(rel))),
  ]);
  // Every declarer is held to its own list of keys: the manifest to the manifest's, the marketplace entry to those and its own.
  const unreadKeys = sortedUnique(declarers.flatMap((d, i) => {
    const known = i === entryAt ? [...MANIFEST_KEYS, ...ENTRY_KEYS] : MANIFEST_KEYS;
    const inner = isObj(d['experimental']) ? Object.keys(d['experimental']).filter((k) => !EXPERIMENTAL_KEYS.includes(k)).map((k) => `experimental.${k}`) : [];
    return [...Object.keys(d).filter((k) => !known.includes(k)), ...inner];
  }));
  const mcpServers = declaredNames(tree, s, 'mcpServers', '.mcp.json', declared);
  const lspServers = declaredNames(tree, s, 'lspServers', '.lsp.json', declared);
  const monitors = monitorNames(tree, s, declared);
  // The locations that are named and not read: a replacing key gives its own paths (or says it is inline), else the default holds.
  // The output styles' own share is kept apart too (D-9996): a named path alone does not say which key named it.
  const otherLocations: string[] = rootSkill && !under(custom.skills, 'SKILL.md') ? ['SKILL.md'] : [];
  const outputStyles: string[] = [];
  for (const { key, dir } of NAMED_LOCATIONS) {
    const locs: string[] = [];
    if (!replaced(key)) {
      if ([...s.files.keys()].some((k) => k.startsWith(`${dir}/`))) locs.push(`${dir}/`);
    } else {
      const named = customPaths(s, declared.filter((d) => pathListOf(d[key]) !== null), key);
      refuseReplacedDir(s, key, dir, named);
      locs.push(...named);
      if (declared.some((d) => d[key] !== undefined && pathListOf(d[key]) === null)) locs.push(`${key} (in the manifest)`);
    }
    otherLocations.push(...locs);
    if (key === 'outputStyles') outputStyles.push(...locs);
  }
  // A workflow is a script Claude Code runs, so every file of one (under `workflows/`, or under what the manifest's `workflows` names)
  // is listed with the scripts, and a package carrying one is stored unmeasured like a script (D-9974).
  const workflowRoots = replaced('workflows') ? customPaths(s, declared, 'workflows') : ['workflows']; // any other form is refused (customPaths), never read as no workflows
  const workflowFiles = [...s.files].filter(([k, x]) => x.kind !== 'dir' && workflowRoots.some((r) => k === r || k.startsWith(`${r}/`))).map(([k]) => k);
  const templates: { path: string; text: string }[] = [];
  let truncated = false;
  const candidates = [...s.files.entries()]
    .filter(([rel, e]) => (e.kind === 'file' || e.kind === 'link') && /^flows\/[^/]+\.json$/.test(rel))
    .map(([rel]) => rel)
    .sort(byString);
  for (const rel of candidates) {
    const text = tree.texts.get(fullPath(s, rel));
    // A link at a template path is not a template: it is left out and named in the detail like any other skipped one.
    if (s.files.get(rel)!.kind === 'link' || text === undefined || !KIT_TEMPLATE_PATH_RE.test(rel) || templates.length >= KIT_TEMPLATE_MAX || utf8Bytes(text) > KIT_TEMPLATE_MAX_BYTES) {
      truncated = true;
      continue;
    }
    templates.push({ path: rel, text });
  }
  const { bytes, files } = totals(s);
  // The marketplace entry's name is the one the store holds; a plugin.json of another name is what a session sees (its skills are
  // namespaced by it), so the check carries both (D-9957, M9).
  const own = entryAt === 1 ? declarers[0]!['name'] : undefined;
  const manifestName = typeof own === 'string' && own !== plugin ? own : null;
  const parts: KitCheckedParts = {
    skills: sortedUnique([...childNames(s, 'skills', '', 'SKILL.md'), ...custom.skills.flatMap((r) => skillNamesAt(s, r, plugin))]),
    agents: sortedUnique([...(replaced('agents') ? [] : childNames(s, 'agents', '.md', null)), ...custom.agents.flatMap((r) => mdNamesAt(s, r))]),
    commands: sortedUnique([...(replaced('commands') ? [] : childNames(s, 'commands', '.md', null)), ...custom.commands.flatMap((r) => mdNamesAt(s, r))]),
    hookEvents,
    mcpServers,
    scripts: sortedUnique([...scriptsOf(s), ...workflowFiles]),
    unreadKeys,
    lspServers,
    monitors,
    otherLocations: sortedUnique(otherLocations),
    unknownEntries: unknownRootEntries(s, declared),
    outputStyles: sortedUnique(outputStyles),
  };
  refuseUnshowable(parts, manifestName);
  return { truncated, root: s.root, pkg: { name, plugin, manifestName, version, bytes, files, wrapped: false, parts, templates } };
}

/** A name the confirm screen shows is one plain line within the reader's bound: no control character, no Unicode format character
 *  (zero-width characters, bidi overrides and isolates). A package holding one is refused here, as the reader would refuse the check. */
function refuseUnshowable(parts: KitCheckedParts, manifestName: string | null): void {
  const lists: [string, readonly string[]][] = [...Object.entries(parts), ['manifest name', manifestName === null ? [] : [manifestName]]];
  for (const [what, names] of lists) {
    for (const n of names) {
      if (n.length === 0 || n.length > KIT_CHECK_LIMITS.partNameChars || !isShowableName(n)) {
        throw new Refuse('unholdable', `a name in the package's ${what} (${JSON.stringify(n.slice(0, 40))}) is empty, too long, or holds a control or invisible character, which the confirm screen cannot show`);
      }
    }
  }
}

/** A plain skill folder, wrapped as a plugin: the box packs it under `skills/<skill>/`, so its scripts are named there. */
function buildWrapped(tree: KitTree, s: Scope, skill: string, sourceName: string, version: string): Built {
  const name = holdableName(skill, sourceName, version);
  checkLinks(s);
  const hookEvents = sortedUnique(frontmatterEvents(tree, s, (rel) => SKILL_FILE_RE.test(rel)));
  const { bytes, files } = totals(s);
  const parts: KitCheckedParts = {
    skills: [skill], agents: [], commands: [], hookEvents, mcpServers: [],
    scripts: scriptsOf(s).map((p) => `skills/${skill}/${p}`),
    // A skill folder is no plugin root: the box packs it under `skills/<skill>/` beside the manifest it generates, so nothing in it
    // sits at a root Claude Code loads from (D-9980).
    unreadKeys: [], lspServers: [], monitors: [], otherLocations: [], unknownEntries: [], outputStyles: [],
  };
  refuseUnshowable(parts, null);
  return { truncated: false, root: s.root, pkg: { name, plugin: skill, manifestName: null, version, bytes, files, wrapped: true, parts, templates: [] } };
}

/** A marketplace entry's `source` as a directory in this repository (`''` is the root), or a refusal word: only a string that
 *  starts with `./` (or is `.`) and holds no `..` names a place inside the repository. */
function entryRoot(source: unknown, plugin: string): string {
  const external = (why: string): Refuse => new Refuse('external-plugin-source', `the plugin "${plugin}" ${why}`);
  if (typeof source !== 'string' || (source !== '.' && !source.startsWith('./'))) throw external('names a source that is not a path in this repository');
  const segs = source.split('/').filter((x) => x !== '' && x !== '.');
  if (segs.includes('..')) throw external('names a source outside this repository');
  const root = segs.join('/');
  if (root !== '' && !KIT_PATH_RE.test(root)) throw new Refuse('unholdable', `the plugin "${plugin}" lives at a path the store cannot name`);
  return root;
}

interface MarketEntry { name: string; source: unknown; raw: Record<string, unknown> }
interface Market { name: string; plugins: MarketEntry[] }

function readMarketplace(tree: KitTree, root: Scope): Market {
  const v = readManifest(tree, root, '.claude-plugin/marketplace.json');
  if (v === undefined) throw new Refuse('no-manifest', 'the repository has no .claude-plugin/marketplace.json');
  const bad = (why: string): Refuse => new Refuse('manifest-unreadable', `.claude-plugin/marketplace.json ${why}`);
  if (!isObj(v) || typeof v['name'] !== 'string' || !Array.isArray(v['plugins'])) throw bad('is not {name, plugins}');
  const plugins: MarketEntry[] = [];
  for (const p of v['plugins'] as unknown[]) {
    if (!isObj(p) || typeof p['name'] !== 'string' || p['source'] === undefined || p['source'] === null) throw bad('holds a plugin without a name and a source');
    if (plugins.some((q) => q.name === p['name'])) throw bad(`names the plugin "${p['name'] as string}" twice`);
    plugins.push({ name: p['name'], source: p['source'], raw: p });
  }
  return { name: v['name'], plugins };
}

function packageAt(tree: KitTree, root: string, plugin: string, sourceName: string, version: string, entry: MarketEntry): Built {
  const s = scopeOf(tree, root);
  if (s === null) throw new Refuse('not-found', `the plugin "${plugin}" has no files at ${root}`);
  const manifest = readManifest(tree, s, '.claude-plugin/plugin.json');
  if (manifest !== undefined && !isObj(manifest)) throw unreadable(`${fullPath(s, '.claude-plugin/plugin.json')} is not a JSON object`);
  // The manifest is the plugin.json when there is one; an entry with none stands for it, with the marketplace's own keys beside.
  return manifest === undefined
    ? buildPlugin(tree, s, plugin, sourceName, version, [entry.raw], 0)
    : buildPlugin(tree, s, plugin, sourceName, version, [manifest, entry.raw], 1);
}

/** The Atlassian CLI's source name is its own release's alone: a repository or a marketplace whose name comes to it is refused, so
 *  nothing else is ever stored under the name the gateway's twg row reads. */
function refuseReserved(sourceName: string): void {
  if (sourceName === KIT_TWG_SOURCE_NAME) throw new Refuse('source-name-taken', `the source name "${sourceName}" is kept for the Atlassian CLI's own release`);
}

function decide(source: KitInstallSource, commit: string, tree: KitTree): { built: Built[]; sourceName: string } {
  // The size caps first: regular-file bytes, and regular files plus links.
  let bytes = 0; let files = 0;
  for (const e of tree.entries) {
    if (e.kind === 'file') { bytes += e.bytes; files += 1; } else if (e.kind === 'link') files += 1;
  }
  if (bytes > KIT_INSTALL_MAX_BYTES) throw new Refuse('over-size', `the tree holds ${bytes} bytes of files, over ${KIT_INSTALL_MAX_BYTES}`);
  if (files > KIT_INSTALL_MAX_FILES) throw new Refuse('over-size', `the tree holds ${files} files, over ${KIT_INSTALL_MAX_FILES}`);

  const version = commit.slice(0, 12);
  const repoRoot = scopeOf(tree, '')!;

  // The tree the box itself built from the checked release (`agent/src/testbox/twgPackage.ts`): one plugin, judged as any other is.
  if (source.kind === 'twg-release') {
    const manifest = readManifest(tree, repoRoot, '.claude-plugin/plugin.json');
    if (!isObj(manifest) || manifest['name'] !== KIT_TWG_PLUGIN) throw new Refuse('no-manifest', `the captured package names no plugin ${KIT_TWG_PLUGIN}`);
    return { built: [buildPlugin(tree, repoRoot, KIT_TWG_PLUGIN, KIT_TWG_SOURCE_NAME, version, [manifest])], sourceName: KIT_TWG_SOURCE_NAME };
  }

  if (source.kind === 'repo') {
    const sourceName = source.repo.toLowerCase().replace('/', '-');
    refuseReserved(sourceName);
    if (!KIT_STORE_NAME_RE.test(sourceName)) throw new Refuse('unholdable', `the source name "${sourceName}" is outside the store's name rules`);
    const s = source.path === null ? repoRoot : scopeOf(tree, source.path);
    if (s === null) throw new Refuse('not-found', `the repository has no directory ${source.path ?? ''}`);
    const manifest = readManifest(tree, s, '.claude-plugin/plugin.json');
    if (manifest !== undefined) {
      if (!isObj(manifest) || typeof manifest['name'] !== 'string') throw new Refuse('manifest-unreadable', `${fullPath(s, '.claude-plugin/plugin.json')} names no plugin`);
      return { built: [buildPlugin(tree, s, manifest['name'], sourceName, version, [manifest])], sourceName };
    }
    if (isFileIn(s, 'SKILL.md')) {
      const skill = source.path === null ? source.repo.slice(source.repo.indexOf('/') + 1).toLowerCase() : source.path.slice(source.path.lastIndexOf('/') + 1);
      const wrapped = buildWrapped(tree, s, skill, sourceName, version);
      // The box adds `.claude-plugin/plugin.json` to the tar it packs (one file and its bytes), and the pull holds that tar to the same
      // bounds, so the check counts it here: a check never passes a tar the pull refuses.
      const manifestBytes = `${JSON.stringify({ name: skill, version })}\n`.length;
      if (wrapped.pkg.files + 1 > KIT_INSTALL_MAX_FILES || wrapped.pkg.bytes + manifestBytes > KIT_INSTALL_MAX_BYTES) {
        throw new Refuse('over-size', `the skill holds ${wrapped.pkg.files} files and ${wrapped.pkg.bytes} bytes, and the generated plugin manifest adds one file past ${KIT_INSTALL_MAX_FILES} files or ${KIT_INSTALL_MAX_BYTES} bytes`);
      }
      return { built: [wrapped], sourceName };
    }
    throw new Refuse('no-manifest', 'neither a .claude-plugin/plugin.json nor a SKILL.md is where the source names');
  }

  const market = readMarketplace(tree, repoRoot);
  const sourceName = market.name;
  refuseReserved(sourceName);
  // The store's name grammar allows `@` (a store name is `<plugin>@<source>`), so a source name holding one needs its own guard.
  if (sourceName.includes('@')) throw new Refuse('unholdable', `the marketplace name "${sourceName}" holds an @, which separates a plugin from its source`);
  if (!KIT_STORE_NAME_RE.test(sourceName)) throw new Refuse('unholdable', `the marketplace name "${sourceName}" is outside the store's name rules`);
  let chosen = market.plugins;
  if (source.kind === 'marketplace-plugin') {
    chosen = market.plugins.filter((p) => p.name === source.plugin);
    if (chosen.length === 0) throw new Refuse('not-found', `the marketplace lists no plugin "${source.plugin}"`);
  } else if (chosen.length === 0) {
    throw new Refuse('no-manifest', 'the marketplace lists no plugin');
  }
  const built = chosen.map((p) => packageAt(tree, entryRoot(p.source, p.name), p.name, sourceName, version, p));
  // The tar holds each package's whole scope, so a file under two packages' roots (a plugin at ./ beside nested ones) is packed twice:
  // the pull holds the tar to the same bounds, so the sum of the scopes is bounded here too (M1).
  const packedBytes = built.reduce((n, b) => n + b.pkg.bytes, 0);
  const packedFiles = built.reduce((n, b) => n + b.pkg.files, 0);
  if (packedBytes > KIT_INSTALL_MAX_BYTES || packedFiles > KIT_INSTALL_MAX_FILES) throw new Refuse('over-size', `the packages together hold ${packedFiles} files and ${packedBytes} bytes once each is packed, past ${KIT_INSTALL_MAX_FILES} files or ${KIT_INSTALL_MAX_BYTES} bytes`);
  return { built, sourceName };
}

/** What a fetched tree holds, for the source the operator named at the pinned `commit`: the packages (each named
 *  `<plugin>@<source name>`, at the commit's first 12 characters) and the source's name, or one refusal word with a detail. `detail`
 *  on success is set only when a package's templates were cut at a cap. */
export function checkKitTree(source: KitInstallSource, commit: string, tree: KitTree): KitCheckResult {
  try {
    const { built, sourceName } = decide(source, commit, tree);
    const cut = built.filter((b) => b.truncated).map((b) => b.pkg.name);
    const notes: string[] = [];
    if (cut.length > 0) notes.push(`Some templates of ${cut.join(', ')} are not shown: past ${KIT_TEMPLATE_MAX} files or ${KIT_TEMPLATE_MAX_BYTES} bytes each, with a path outside flows/<name>.json, or with no text carried.`);
    return { ok: true, packages: built.map((b) => b.pkg), roots: Object.fromEntries(built.map((b) => [b.pkg.name, b.root] as const)), sourceName, detail: notes.length === 0 ? null : notes.join(' ') };
  } catch (e) {
    if (e instanceof Refuse) return { ok: false, refusal: e.refusal, detail: e.detail };
    throw e;
  }
}
