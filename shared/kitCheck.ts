// Context C12 Kit, L1 policy (Kit W25, Task 3; plan docs/superpowers/plans/2026-12-18-kit-w25-install.md). The ONE decider that
// reads a fetched repository tree and answers which packages it holds, or one refusal word. The test box's kit runner builds the
// `KitTree` from a git checkout (no link followed out of it, no `.git`) and calls `checkKitTree`; the server applies
// `sourceNameTakenOf` when a check arrives, because the box cannot see the catalogue. Pure: it imports `shared/` siblings only
// (the PWA bundles them), makes no I/O and reads no clock.

import { KIT_STORE_NAME_RE, isKitStoreHoldable } from './kit.js';
import { KIT_PATH_RE, KIT_PLUGIN_NAME_RE, type KitCheckedPackage, type KitFetchRefusal, type KitInstallSource } from './kitInstall.js';
import { utf8Encode } from './utf8.js';

/** An install may hold at most this many bytes of regular files, and this many files (regular files and links), in the tree. */
export const KIT_INSTALL_MAX_BYTES = 64 * 1024 * 1024;
export const KIT_INSTALL_MAX_FILES = 2000;
/** A package shows at most this many `flows/*.json` templates, each of at most this many bytes of text. */
export const KIT_TEMPLATE_MAX = 16;
export const KIT_TEMPLATE_MAX_BYTES = 65536;

/** One entry of the fetched tree. `path` is repository-relative and `/`-separated, with no leading `./`. A `link` carries its
 *  `target` and never counts toward bytes; `bytes` is a regular file's size. */
export interface KitTreeEntry { path: string; kind: 'file' | 'link' | 'dir' | 'other'; bytes: number; exec: boolean; target: string | null }
/** The tree and the text of the files the check asks for: every `.claude-plugin/*.json`, `hooks/hooks.json`, `.mcp.json`, every
 *  `SKILL.md`'s first 4 KiB and `flows/*.json`, by repository-relative path. A file the rule needs that `texts` does not carry is
 *  `manifest-unreadable` for a manifest and otherwise ignored. */
export interface KitTree { entries: KitTreeEntry[]; texts: ReadonlyMap<string, string> }

export type KitCheckResult =
  | { ok: true; packages: KitCheckedPackage[]; sourceName: string; detail: string | null }
  | { ok: false; refusal: KitFetchRefusal; detail: string };

class Refuse extends Error {
  constructor(readonly refusal: KitFetchRefusal, readonly detail: string) { super(detail); }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const byString = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const sortedUnique = (xs: Iterable<string>): string[] => [...new Set(xs)].sort(byString);

function parseJson(text: string): unknown | undefined {
  try { return JSON.parse(text) as unknown; } catch { return undefined; }
}

/** The keys of `o[key]` when it is an object, else none (a path or an array there names no part this check can read). */
const keysOf = (o: Record<string, unknown> | null, key: string): string[] => {
  const v = o === null ? undefined : o[key];
  return isObj(v) ? Object.keys(v) : [];
};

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
  if (!isFileIn(s, rel)) return undefined;
  const path = fullPath(s, rel);
  const text = tree.texts.get(path);
  if (text === undefined) throw new Refuse('manifest-unreadable', `${path} could not be read`);
  const v = parseJson(text);
  if (v === undefined) throw new Refuse('manifest-unreadable', `${path} is not JSON`);
  return v;
}

/** A hooks or servers file: ignored when its text is not carried, but present text that is not a JSON object is refused. */
function readPartsFile(tree: KitTree, s: Scope, rel: string): Record<string, unknown> | null {
  if (!isFileIn(s, rel)) return null;
  const path = fullPath(s, rel);
  const text = tree.texts.get(path);
  if (text === undefined) return null;
  const v = parseJson(text);
  if (!isObj(v)) throw new Refuse('manifest-unreadable', `${path} is not a JSON object`);
  return v;
}

/** The names a directory's direct children carry: `<dir>/<name><ext>` as `<name>` (or `<name>/<leaf>` when `leaf` is given). */
function childNames(s: Scope, dir: string, ext: string, leaf: string | null): string[] {
  const out: string[] = [];
  for (const [rel, e] of s.files) {
    if (e.kind !== 'file' || !rel.startsWith(`${dir}/`)) continue;
    const rest = rel.slice(dir.length + 1).split('/');
    if (leaf === null) {
      if (rest.length === 1 && rest[0]!.endsWith(ext) && rest[0]!.length > ext.length) out.push(rest[0]!.slice(0, -ext.length));
    } else if (rest.length === 2 && rest[1] === leaf) out.push(rest[0]!);
  }
  return sortedUnique(out);
}

/** Executable regular files, and every regular file under `scripts/` or `bin/`, by path relative to the scope. */
function scriptsOf(s: Scope): string[] {
  const out: string[] = [];
  for (const [rel, e] of s.files) {
    if (e.kind !== 'file') continue;
    if (e.exec || rel.startsWith('scripts/') || rel.startsWith('bin/')) out.push(rel);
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

interface Built { pkg: KitCheckedPackage; truncated: boolean }

function holdableName(plugin: string, sourceName: string, version: string): string {
  const name = `${plugin}@${sourceName}`;
  if (!KIT_PLUGIN_NAME_RE.test(plugin)) throw new Refuse('unholdable', `the plugin name "${plugin}" is outside the store's name rules`);
  if (!isKitStoreHoldable(name, version)) throw new Refuse('unholdable', `"${name}" at version ${version} is outside the store's rules`);
  return name;
}

/** A plugin: the parts its tree and its manifest (the plugin manifest, or the marketplace entry that stands for one) name. */
function buildPlugin(tree: KitTree, s: Scope, plugin: string, sourceName: string, version: string, inline: Record<string, unknown> | null): Built {
  const name = holdableName(plugin, sourceName, version);
  const hooks = readPartsFile(tree, s, 'hooks/hooks.json');
  const mcp = readPartsFile(tree, s, '.mcp.json');
  const templates: { path: string; text: string }[] = [];
  let truncated = false;
  const candidates = [...s.files.entries()]
    .filter(([rel, e]) => e.kind === 'file' && /^flows\/[^/]+\.json$/.test(rel))
    .map(([rel]) => rel)
    .sort(byString);
  for (const rel of candidates) {
    const text = tree.texts.get(fullPath(s, rel));
    if (text === undefined || !KIT_PATH_RE.test(rel)) continue;
    if (templates.length >= KIT_TEMPLATE_MAX || utf8Encode(text).length > KIT_TEMPLATE_MAX_BYTES) { truncated = true; continue; }
    templates.push({ path: rel, text });
  }
  const { bytes, files } = totals(s);
  return {
    truncated,
    pkg: {
      name, plugin, version, bytes, files, wrapped: false,
      parts: {
        skills: childNames(s, 'skills', '', 'SKILL.md'),
        agents: childNames(s, 'agents', '.md', null),
        commands: childNames(s, 'commands', '.md', null),
        hookEvents: sortedUnique([...keysOf(hooks, 'hooks'), ...keysOf(inline, 'hooks')]),
        mcpServers: sortedUnique([...keysOf(mcp, 'mcpServers'), ...keysOf(inline, 'mcpServers')]),
        scripts: scriptsOf(s),
      },
      templates,
    },
  };
}

/** A plain skill folder, wrapped as a plugin: the box packs it under `skills/<skill>/`, so its scripts are named there. */
function buildWrapped(s: Scope, skill: string, sourceName: string, version: string): Built {
  const name = holdableName(skill, sourceName, version);
  const { bytes, files } = totals(s);
  return {
    truncated: false,
    pkg: {
      name, plugin: skill, version, bytes, files, wrapped: true,
      parts: {
        skills: [skill], agents: [], commands: [], hookEvents: [], mcpServers: [],
        scripts: scriptsOf(s).map((p) => `skills/${skill}/${p}`),
      },
      templates: [],
    },
  };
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
  return buildPlugin(tree, s, plugin, sourceName, version, manifest === undefined ? entry.raw : isObj(manifest) ? manifest : entry.raw);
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

  if (source.kind === 'repo') {
    const sourceName = source.repo.toLowerCase().replace('/', '-');
    if (!KIT_STORE_NAME_RE.test(sourceName)) throw new Refuse('unholdable', `the source name "${sourceName}" is outside the store's name rules`);
    const s = source.path === null ? repoRoot : scopeOf(tree, source.path);
    if (s === null) throw new Refuse('not-found', `the repository has no directory ${source.path ?? ''}`);
    const manifest = readManifest(tree, s, '.claude-plugin/plugin.json');
    if (manifest !== undefined) {
      if (!isObj(manifest) || typeof manifest['name'] !== 'string') throw new Refuse('manifest-unreadable', `${fullPath(s, '.claude-plugin/plugin.json')} names no plugin`);
      return { built: [buildPlugin(tree, s, manifest['name'], sourceName, version, manifest)], sourceName };
    }
    if (isFileIn(s, 'SKILL.md')) {
      const skill = source.path === null ? source.repo.slice(source.repo.indexOf('/') + 1).toLowerCase() : source.path.slice(source.path.lastIndexOf('/') + 1);
      return { built: [buildWrapped(s, skill, sourceName, version)], sourceName };
    }
    throw new Refuse('no-manifest', 'neither a .claude-plugin/plugin.json nor a SKILL.md is where the source names');
  }

  const market = readMarketplace(tree, repoRoot);
  const sourceName = market.name;
  if (!KIT_STORE_NAME_RE.test(sourceName) || sourceName.includes('@')) throw new Refuse('unholdable', `the marketplace name "${sourceName}" is outside the store's name rules`);
  let chosen = market.plugins;
  if (source.kind === 'marketplace-plugin') {
    chosen = market.plugins.filter((p) => p.name === source.plugin);
    if (chosen.length === 0) throw new Refuse('not-found', `the marketplace lists no plugin "${source.plugin}"`);
  } else if (chosen.length === 0) {
    throw new Refuse('no-manifest', 'the marketplace lists no plugin');
  }
  const built = chosen.map((p) => packageAt(tree, entryRoot(p.source, p.name), p.name, sourceName, version, p));
  return { built, sourceName };
}

/** What a fetched tree holds, for the source the operator named at the pinned `commit`: the packages (each named
 *  `<plugin>@<source name>`, at the commit's first 12 characters) and the source's name, or one refusal word with a detail. `detail`
 *  on success is set only when a package's templates were cut at a cap. */
export function checkKitTree(source: KitInstallSource, commit: string, tree: KitTree): KitCheckResult {
  try {
    const { built, sourceName } = decide(source, commit, tree);
    const cut = built.filter((b) => b.truncated).map((b) => b.pkg.name);
    return {
      ok: true,
      packages: built.map((b) => b.pkg),
      sourceName,
      detail: cut.length === 0 ? null : `Some templates of ${cut.join(', ')} are not shown: past ${KIT_TEMPLATE_MAX} files or ${KIT_TEMPLATE_MAX_BYTES} bytes each.`,
    };
  } catch (e) {
    if (e instanceof Refuse) return { ok: false, refusal: e.refusal, detail: e.detail };
    throw e;
  }
}

/** True when another source already holds this check's source name at another location (compared without regard to case: a
 *  repository's owner and name are case-insensitive, and the name is lowercased). The box cannot see the catalogue, so the
 *  server applies this when a check arrives, and the install is then `refused` `source-name-taken`. */
export function sourceNameTakenOf(
  check: { source: { name: string; location: string } },
  sources: readonly { name: string; location: string }[],
): boolean {
  const here = check.source.location.toLowerCase();
  return sources.some((s) => s.name === check.source.name && s.location.toLowerCase() !== here);
}
