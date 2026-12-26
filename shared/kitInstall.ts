// Context C12 Kit, L0 vocabulary (Kit W25, Task 2; plan docs/superpowers/plans/2026-12-18-kit-w25-install.md). The operator
// installs a Claude Code plugin package from a GitHub repository: the test box fetches and checks it, the operator confirms, the
// fleet box places it in the store. This file is the words both sides share: the source an install names, the two refusal
// vocabularies (the fetch's and the delivery's), the install's states, the check the box reports and the view the console
// reads, with the one reader of each wire shape. The four frames that carry them are read by
// `shared/testbox.ts#readTestboxFrame` (the frame family's one reader), which calls the readers here for the two nested shapes.
// It imports `shared/` siblings only, because the PWA bundles it: no `node:*`, so no hashing here. The listing's hash is taken
// where `node:crypto` may be imported, and `kitListingText` builds the text that is hashed.

import { KIT_STORE_NAME_RE, isKitStoreHoldable } from './kit.js';
import type { TwgRefusal } from './refusal.js';
import { utf8Bytes, utf8Encode } from './utf8.js';

// ─── The source ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** `owner/repo` of a GitHub repository: an owner of at most 39 characters (letters, digits, `-`, starting alphanumeric) and a
 *  repository name of at most 100 characters (letters, digits, `.`, `_`, `-`), which is never `.` or `..`. */
export const KIT_REPO_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/;
/** A branch, tag or commit: 1 to 128 of `[A-Za-z0-9._/-]`, holding no `..` and no `//`, never starting with `-` (an option to
 *  git) or `/`. */
export const KIT_REF_RE = /^(?!-)(?!\/)(?!.*\.\.)(?!.*\/\/)[A-Za-z0-9._/-]{1,128}$/;
/** A path inside the repository: relative `/`-separated segments of `[A-Za-z0-9._-]`, no `.` or `..` segment, at most 256 bytes. */
export const KIT_PATH_RE = /^(?=.{1,256}$)(?!(?:.*\/)?\.{1,2}(?:\/|$))[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/;
/** A plugin's name inside a marketplace: lowercase, never holding `@` (the store name is `<plugin>@<source>`). */
export const KIT_PLUGIN_NAME_RE = /^[a-z0-9_][a-z0-9._-]{0,63}$/;

/** A manifest id of the pinned Atlassian CLI release (`shared/twgManifest.ts#TWG_MANIFEST`). */
export const KIT_TWG_MANIFEST_RE = /^twg-manifest-[1-9][0-9]{0,5}$/;
/** The source name the Atlassian CLI's own release is stored under, and its one plugin (Kit wave 23, slice 3): the store name is
 *  `ccrc-twg@twg-release`. The name is reserved: no repository and no marketplace installs a package under it
 *  (`shared/kitCheck.ts`, `installDecide.ts#checkMatchesSource`). */
export const KIT_TWG_SOURCE_NAME = 'twg-release';
export const KIT_TWG_PLUGIN = 'ccrc-twg';

/** What the operator asked for, decided once: a repository that is itself a package (`path` names a package inside it, or null for
 *  the root), one plugin of a marketplace repository, a whole marketplace, or the pinned release of the Atlassian CLI, which carries
 *  the manifest's id and never an address, a version or a hash (each side has its own pins). */
export type KitInstallSource =
  | { kind: 'repo'; repo: string; path: string | null; ref: string | null }
  | { kind: 'marketplace-plugin'; repo: string; plugin: string; ref: string | null }
  | { kind: 'marketplace'; repo: string; ref: string | null }
  | { kind: 'twg-release'; manifest: string };
/** The three sources that are fetched from a repository. */
export type KitRepoInstallSource = Exclude<KitInstallSource, { kind: 'twg-release' }>;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** True when `o` has exactly these keys: a missing key and an extra one are both refused. */
const hasExactly = (o: Record<string, unknown>, keys: readonly string[]): boolean => {
  const own = Object.keys(o);
  return own.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(o, k));
};
/** A ref is null, or inside the grammar, and when it is spelled in full (`refs/…`) it names a branch or a tag: never a pull ref
 *  or another namespace, which can point at a fork's commit (the box reads only `refs/heads/*` and `refs/tags/*`). */
const refOrNull = (v: unknown): boolean =>
  v === null || (typeof v === 'string' && KIT_REF_RE.test(v) && (!v.startsWith('refs/') || v.startsWith('refs/heads/') || v.startsWith('refs/tags/')));

/** THE ONE READER of an install source on every side (the door's body, the frame, the stored row, the view): a value read, or
 *  `null` for any shape it does not accept, an extra field and a field outside its grammar included. */
export function readKitInstallSource(v: unknown): KitInstallSource | null {
  if (!isObj(v)) return null;
  if (v['kind'] === 'repo') {
    if (!hasExactly(v, ['kind', 'repo', 'path', 'ref'])) return null;
    const { repo, path, ref } = v;
    if (typeof repo !== 'string' || !KIT_REPO_RE.test(repo)) return null;
    if (path !== null && (typeof path !== 'string' || !KIT_PATH_RE.test(path))) return null;
    if (!refOrNull(ref)) return null;
    return { kind: 'repo', repo, path: path as string | null, ref: ref as string | null };
  }
  if (v['kind'] === 'marketplace-plugin') {
    if (!hasExactly(v, ['kind', 'repo', 'plugin', 'ref'])) return null;
    const { repo, plugin, ref } = v;
    if (typeof repo !== 'string' || !KIT_REPO_RE.test(repo)) return null;
    if (typeof plugin !== 'string' || !KIT_PLUGIN_NAME_RE.test(plugin)) return null;
    if (!refOrNull(ref)) return null;
    return { kind: 'marketplace-plugin', repo, plugin, ref: ref as string | null };
  }
  if (v['kind'] === 'marketplace') {
    if (!hasExactly(v, ['kind', 'repo', 'ref'])) return null;
    const { repo, ref } = v;
    if (typeof repo !== 'string' || !KIT_REPO_RE.test(repo)) return null;
    if (!refOrNull(ref)) return null;
    return { kind: 'marketplace', repo, ref: ref as string | null };
  }
  if (v['kind'] === 'twg-release') {
    if (!hasExactly(v, ['kind', 'manifest'])) return null;
    const { manifest } = v;
    return typeof manifest === 'string' && KIT_TWG_MANIFEST_RE.test(manifest) ? { kind: 'twg-release', manifest } : null;
  }
  return null;
}

// ─── The refusals ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Why a fetch and check came to no package. `interrupted` is in both vocabularies (plan Decision 12): an install a restart
 *  found mid-way. Every member has a key in the map and a sentence in the table. The Atlassian CLI release's two words are the
 *  twg vocabulary's (`shared/refusal.ts#TWG_REFUSALS`), taken from it here and declared there. */
export type KitFetchRefusal =
  | 'fetch-failed' | 'not-found' | 'no-manifest' | 'manifest-unreadable' | 'over-size' | 'unholdable'
  | 'external-plugin-source' | 'source-name-taken' | 'box-busy' | 'not-test-box' | 'box-unsupported' | 'fleet-not-ready'
  | 'interrupted' | 'check-mismatch' | 'store-unreadable'
  | Extract<TwgRefusal, 'twg-release-mismatch' | 'twg-box-not-applied'>;
export const KIT_FETCH_REFUSAL_MAP: Record<KitFetchRefusal, true> = {
  'check-mismatch': true, 'store-unreadable': true,
  'fetch-failed': true, 'not-found': true, 'no-manifest': true, 'manifest-unreadable': true, 'over-size': true, unholdable: true,
  'external-plugin-source': true, 'source-name-taken': true, 'box-busy': true, 'not-test-box': true, 'box-unsupported': true,
  'fleet-not-ready': true, interrupted: true, 'twg-release-mismatch': true, 'twg-box-not-applied': true,
};
export const KIT_FETCH_REFUSALS: readonly KitFetchRefusal[] = Object.keys(KIT_FETCH_REFUSAL_MAP) as KitFetchRefusal[];
export const isKitFetchRefusal = (v: unknown): v is KitFetchRefusal =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(KIT_FETCH_REFUSAL_MAP, v);
/** Each fetch refusal in one plain sentence, the one the Kit page shows. */
export const KIT_FETCH_REFUSAL_SENTENCE: Readonly<Record<KitFetchRefusal, string>> = Object.freeze({
  'fetch-failed': 'The repository could not be fetched.',
  'not-found': 'No repository, branch or tag was found under that name.',
  'no-manifest': 'The repository has no plugin manifest where it was looked for.',
  'manifest-unreadable': 'A manifest or file the check must read is missing, too large, a link, or not valid JSON, or a folder a manifest key replaced holds parts.',
  'over-size': 'The package is larger than the store takes (64 MiB or 2,000 files).',
  unholdable: 'The store cannot hold a package name or version, a part name that cannot be shown honestly, or a link target.',
  'external-plugin-source': 'The marketplace lists a plugin whose files live in another repository, which is not installed from here.',
  'source-name-taken': 'That source name already stands for a different repository.',
  'box-busy': 'The test box is busy with another install. Try again in a moment.',
  'not-test-box': 'This machine is not the test box, so it does not fetch packages.',
  'box-unsupported': 'The test box is too old to fetch packages.',
  'fleet-not-ready': 'The fleet box is not ready to take packages yet.',
  interrupted: 'The fetch was interrupted before it finished.',
  'check-mismatch': 'The test box checked something other than what was asked for, so nothing was installed.',
  'store-unreadable': 'The kit store could not be read to check the source name, so nothing was installed.',
  'twg-release-mismatch': 'The Atlassian CLI release did not pass one of its checks, so nothing was run or packed.',
  'twg-box-not-applied': 'The test box has not applied its release yet. Press Apply release (or Repair) on the test box card, then capture again.',
});

/** Why a confirmed install did not reach the store. `pull-failed` is any other admin-lane code, which rides in `detail`. */
export type KitDeliveryRefusal =
  | 'kit-not-released' | 'kit-tar-absent' | 'kit-hash-mismatch' | 'kit-listing-mismatch' | 'kit-member-refused'
  | 'kit-store-differs' | 'kit-disk-low' | 'kit-disk-unmeasured' | 'kit-disk-full' | 'kit-place-failed' | 'in-session' | 'box-unsupported'
  | 'box-unreachable' | 'fleet-not-ready' | 'pull-failed' | 'interrupted' | 'seed-first';
export const KIT_DELIVERY_REFUSAL_MAP: Record<KitDeliveryRefusal, true> = {
  'seed-first': true,
  'kit-not-released': true, 'kit-tar-absent': true, 'kit-hash-mismatch': true, 'kit-listing-mismatch': true,
  'kit-member-refused': true, 'kit-store-differs': true, 'kit-disk-low': true, 'kit-disk-unmeasured': true, 'kit-disk-full': true,
  'kit-place-failed': true, 'in-session': true, 'box-unsupported': true, 'box-unreachable': true, 'fleet-not-ready': true,
  'pull-failed': true, interrupted: true,
};
export const KIT_DELIVERY_REFUSALS: readonly KitDeliveryRefusal[] = Object.keys(KIT_DELIVERY_REFUSAL_MAP) as KitDeliveryRefusal[];
export const isKitDeliveryRefusal = (v: unknown): v is KitDeliveryRefusal =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(KIT_DELIVERY_REFUSAL_MAP, v);
export const KIT_DELIVERY_REFUSAL_SENTENCE: Readonly<Record<KitDeliveryRefusal, string>> = Object.freeze({
  'kit-not-released': 'The package was not released for delivery by a confirmed install.',
  'kit-tar-absent': 'The test box no longer holds the package it checked.',
  'kit-hash-mismatch': 'The package the fleet box received is not the one that was checked.',
  'kit-listing-mismatch': 'The unpacked files differ from the listing that was checked.',
  'kit-member-refused': 'The package holds a file the store will not place.',
  'kit-store-differs': 'The store already holds a different copy of that package version.',
  'kit-disk-low': 'The fleet box is short of disk space for the package.',
  'kit-disk-unmeasured': 'The free disk space on the fleet box could not be measured.',
  'kit-disk-full': 'The fleet box ran out of disk space while copying the package.',
  'kit-place-failed': 'The package could not be placed in the store.',
  'in-session': 'A delivery is not run from inside a session.',
  // One word each for the two boxes a delivery crosses (the test box's release, the fleet box's pull); the install's detail says which.
  'box-unsupported': 'The test box or the fleet box is too old to take part in this delivery.',
  'box-unreachable': 'The test box or the fleet box could not be reached for this delivery.',
  'fleet-not-ready': 'The fleet box is not ready to take packages yet.',
  'pull-failed': 'The fleet box refused the delivery for another reason.',
  interrupted: 'The delivery was interrupted before it finished.',
  'seed-first': 'The store has not been seeded yet. Apply the seed first, then confirm this install again.',
});

// ─── The install's state ─────────────────────────────────────────────────────────────────────────────────────────────

/** Where an install is: being fetched, checked and waiting for the operator, refused, being placed, in the store, failed on
 *  delivery (Confirm may be tried again within the TTL), declined, or expired unconfirmed. */
export type KitInstallState = 'fetching' | 'checked' | 'refused' | 'placing' | 'stored' | 'delivery-failed' | 'declined' | 'expired';
export const KIT_INSTALL_STATE_MAP: Record<KitInstallState, true> = {
  fetching: true, checked: true, refused: true, placing: true, stored: true, 'delivery-failed': true, declined: true, expired: true,
};
export const KIT_INSTALL_STATES: readonly KitInstallState[] = Object.keys(KIT_INSTALL_STATE_MAP) as KitInstallState[];
/** A checked install waits this long for the operator before it expires. */
export const KIT_INSTALL_TTL_MS = 24 * 3_600_000;

// ─── The check ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** What a checked package carries, by name only (never a command, a URL or an argument). `scripts` are the executable files
 *  the package ships, every file under `scripts/` or `bin/`, and every workflow file (D-9974). `unreadKeys` are the manifest and marketplace-entry keys the check does not read (sorted, de-duplicated):
 *  whatever they declare is not listed above, so the confirm screen warns on a non-empty list as it warns on a hook. */
export interface KitCheckedParts {
  skills: string[]; agents: string[]; commands: string[]; hookEvents: string[]; mcpServers: string[]; scripts: string[];
  unreadKeys: string[];
  /** The language servers (`.lsp.json`, a manifest's `lspServers`) and the monitors (`monitors/monitors.json`, a manifest's
   *  `monitors`) the package starts a command for, by name (D-9970). */
  lspServers: string[]; monitors: string[];
  /** The places Claude Code loads from the package that the check names and does not read: `output-styles/`, `workflows/`,
   *  `themes/` (or the path a replacing key gives) and a root `SKILL.md` whenever one is present and no `skills` key names it,
   *  its hooks counted beside the others (D-9970, D-9997). */
  otherLocations: string[];
  /** The entries at the plugin's root the check does not know (sorted, de-duplicated; a folder by its name, no trailing slash):
   *  none of the default locations, `flows/`, a path a manifest names, or an inert name (`README*`, `LICENSE*`, `LICENCE*`,
   *  `CHANGELOG*`, `NOTICE*`, `.gitignore`, `.gitattributes`). A root `settings.json` or `CLAUDE.md` is always one, whatever a
   *  manifest names (`shared/kitCheck.ts#ALWAYS_LISTED_ROOT_NAMES`). The confirm screen lists them and
   *  warns, and the catalogue row is stored unmeasured (D-9980). Always empty for a wrapped skill folder. */
  unknownEntries: string[];
  /** The package's output styles, by place: `output-styles/` when it holds an entry and no `outputStyles` key replaces it, else
   *  each path the key names, or `outputStyles (in the manifest)` for a form that is not a path (sorted, de-duplicated). Each is
   *  in `otherLocations` too; this list says which of those are output styles, which a path alone does not. An output style
   *  changes the instructions Claude Code gives Claude, and one marked `force-for-plugin` applies itself whenever the plugin is
   *  enabled, so a non-empty list stores the catalogue row unmeasured (D-9996). Always empty for a wrapped skill folder. */
  outputStyles: string[];
}

/** One package the box checked. `name` is the store name `<plugin>@<source>`, `plugin` the plugin's own name. `wrapped` is true
 *  when the repository carried no manifest and the box wrapped it as one. `templates` are the package's own text files the
 *  console may show the operator before Confirm. */
export interface KitCheckedPackage {
  name: string;
  plugin: string;
  /** The plugin manifest's own `name` when a marketplace entry names the plugin otherwise (a session sees the manifest's), else
   *  null. The store name is built from `plugin`, the entry's (D-9957, M9). */
  manifestName: string | null;
  version: string;
  bytes: number;
  files: number;
  wrapped: boolean;
  parts: KitCheckedParts;
  templates: { path: string; text: string }[];
}

/** The box's report of one fetch: the commit, the source name and where it came from, the packages, the tar's hash and size,
 *  and the listing of the unpacked tree with its hash. `listing` is the sorted `<path> <bytes>` and `<path> -> <target>` lines of
 *  the unpacked tree, prefixed by `<name>/` per package, in exactly `_kit_tree_listing`'s form (`kitListingText`);
 *  `listingSha256` is the sha256 of exactly that text, taken on the box (this file imports no `node:crypto`). */
export interface KitCheck {
  commit: string;
  source: { name: string; location: string };
  packages: KitCheckedPackage[];
  tarSha256: string;
  tarBytes: number;
  listing: string;
  listingSha256: string;
  /** The Atlassian CLI's recorded contract: present for the `twg-release` source, and for no other. */
  twg?: KitTwgRecord;
}

/** What the test box recorded of the pinned Atlassian CLI release (spec 2026-12-23-kit-twg-test-box §3.3): the manifest, version and
 *  SHA-256 it is of; each command path's options and positional count; and what the release answers when its update policy refuses
 *  it, or `unmeasured`. The server keeps it as the contract record, and `twgOutcome.ts#twgContractHolds` judges it. */
export interface KitTwgRecord {
  v: 1;
  manifest: string;
  version: string;
  sha256: string;
  leaves: Record<string, { options: string[]; positionals: number }>;
  upgrade: KitTwgUpgrade;
}
export type KitTwgUpgrade = { exit: number; code: string | null; message: string } | 'unmeasured';

/** The install as the console reads it. `layered` is the install's package names that some layer already names (an update,
 *  plan Decision 6). */
export interface KitInstallView {
  id: string;
  at: number;
  actor: string;
  source: KitInstallSource;
  state: KitInstallState;
  refusal: KitFetchRefusal | KitDeliveryRefusal | null;
  detail: string | null;
  check: KitCheck | null;
  sourceTrusted: boolean | null;
  layered: readonly string[];
  revision: number;
}

/** The bounds a check is read within: a wider one is not a check this side trusts. */
export const KIT_CHECK_LIMITS = {
  packages: 64, listBytes: 4 * 1024 * 1024, partNames: 2_000, partNameChars: 256, templates: 16, templateBytes: 65536,
  fieldChars: 4096, lineChars: 4096,
} as const;
/** A template's path (plan Decision 9): `flows/<stem>.json`, the stem one path segment. */
export const KIT_TEMPLATE_PATH_RE = /^flows\/[A-Za-z0-9._-]+\.json$/;

const HEX40 = /^[0-9a-f]{40}$/;
const HEX64 = /^[0-9a-f]{64}$/;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
/** A name shown on the screen is one plain line: no control character (Cc, the C1 controls included), no Unicode format character
 *  (Cf: zero-width characters, bidi overrides and isolates), no line or paragraph separator (Zl, Zp) and none of the invisible
 *  fillers (U+115F, U+1160, U+3164, U+FFA0, U+2800), which show blank or reverse what is around them (D-9957, M10). Ordinary
 *  non-ASCII letters, digits, marks and emoji stay. */
const UNSHOWABLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\p{Cn}\p{Co}\p{Cs}\u115F\u1160\u3164\uFFA0\u2800]/u;
/** Also unshowable: a name with no visible base character (only marks, spaces and separators). One exception to the
 *  default-ignorable rule, chosen deliberately: U+FE0F directly after an emoji-class character (`Extended_Pictographic`) is an
 *  emoji presentation selector, common and visible, so it stays; a selector anywhere else (and U+FE0E, and every other
 *  variation selector) is refused. A keycap or ZWJ emoji sequence is refused (U+200D is Cf). */
const NO_BASE = /^[\p{M}\p{Z}]*$/u;
const EMOJI_PRESENTATION = /(\p{Extended_Pictographic})\uFE0F/gu;
export const isShowableName = (v: string): boolean => {
  const w = v.replace(EMOJI_PRESENTATION, '$1');
  return !UNSHOWABLE.test(w) && !NO_BASE.test(w);
};

const isNat = (v: unknown, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;
const oneLine = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max && isShowableName(v);

function readNames(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length > KIT_CHECK_LIMITS.partNames) return null;
  for (const x of v) if (!oneLine(x, KIT_CHECK_LIMITS.partNameChars)) return null;
  return v.slice() as string[];
}

function readParts(v: unknown): KitCheckedParts | null {
  // Exactly these keys: a check from a box that does not read `.lsp.json`, monitors, the other locations or the unknown root entries
  // is not one this side trusts (no install row is stored yet, so no older shape needs a migration; D-9970, D-9980). So is one
  // without the output styles' list (D-9996).
  if (!isObj(v) || !hasExactly(v, ['skills', 'agents', 'commands', 'hookEvents', 'mcpServers', 'scripts', 'unreadKeys', 'lspServers', 'monitors', 'otherLocations', 'unknownEntries', 'outputStyles'])) return null;
  const skills = readNames(v['skills']); const agents = readNames(v['agents']); const commands = readNames(v['commands']);
  const hookEvents = readNames(v['hookEvents']); const mcpServers = readNames(v['mcpServers']); const scripts = readNames(v['scripts']);
  const unreadKeys = readNames(v['unreadKeys']);
  const lspServers = readNames(v['lspServers']); const monitors = readNames(v['monitors']); const otherLocations = readNames(v['otherLocations']);
  const unknownEntries = readNames(v['unknownEntries']); const outputStyles = readNames(v['outputStyles']);
  if (!skills || !agents || !commands || !hookEvents || !mcpServers || !scripts || !unreadKeys || !lspServers || !monitors || !otherLocations || !unknownEntries || !outputStyles) return null;
  return { skills, agents, commands, hookEvents, mcpServers, scripts, unreadKeys, lspServers, monitors, otherLocations, unknownEntries, outputStyles };
}

/** One package of a check whose source is `sourceName`: its name is exactly `<plugin>@<sourceName>`, so a package can never be
 *  stored under another source's name. */
function readCheckedPackage(v: unknown, sourceName: string): KitCheckedPackage | null {
  if (!isObj(v) || !hasExactly(v, ['name', 'plugin', 'manifestName', 'version', 'bytes', 'files', 'wrapped', 'parts', 'templates'])) return null;
  const { name, plugin, manifestName, version, bytes, files, wrapped, templates } = v;
  if (manifestName !== null && !oneLine(manifestName, KIT_CHECK_LIMITS.partNameChars)) return null;
  if (typeof name !== 'string' || typeof version !== 'string' || !isKitStoreHoldable(name, version)) return null;
  if (typeof plugin !== 'string' || !KIT_PLUGIN_NAME_RE.test(plugin) || name !== `${plugin}@${sourceName}`) return null;
  if (!isNat(bytes) || !isNat(files) || typeof wrapped !== 'boolean') return null;
  const parts = readParts(v['parts']);
  if (parts === null) return null;
  if (!Array.isArray(templates) || templates.length > KIT_CHECK_LIMITS.templates) return null;
  const tpl: { path: string; text: string }[] = [];
  for (const t of templates) {
    if (!isObj(t) || !hasExactly(t, ['path', 'text'])) return null;
    if (typeof t['path'] !== 'string' || !KIT_PATH_RE.test(t['path']) || !KIT_TEMPLATE_PATH_RE.test(t['path'])) return null;
    if (typeof t['text'] !== 'string' || utf8Bytes(t['text']) > KIT_CHECK_LIMITS.templateBytes) return null;
    tpl.push({ path: t['path'], text: t['text'] });
  }
  return { name, plugin, manifestName, version, bytes, files, wrapped, parts, templates: tpl };
}

/** A record holds at most this many command paths, options in one path, positionals and characters of the refusal's message. */
export const KIT_TWG_RECORD_LIMITS = { leaves: 256, options: 256, positionals: 32, messageChars: 1024 } as const;
const TWG_LEAF_RE = /^[a-z][a-z0-9-]{0,63}(?: [a-z][a-z0-9-]{0,63}){0,7}$/;
const TWG_OPTION_RE = /^--?[A-Za-z0-9][A-Za-z0-9-]{0,63}$/;
const TWG_CODE_RE = /^[A-Za-z0-9_.-]{1,64}$/;

/** THE ONE READER of the leaves and the refusal's shape, which the capture unit writes and the box and the server both read: the
 *  two values, or null for any shape it does not accept. Null in the refusal's place says it was not measured. */
export function readTwgMeasured(leaves: unknown, upgrade: unknown): Pick<KitTwgRecord, 'leaves' | 'upgrade'> | null {
  if (!isObj(leaves)) return null;
  const names = Object.keys(leaves);
  if (names.length > KIT_TWG_RECORD_LIMITS.leaves) return null;
  const read: KitTwgRecord['leaves'] = {};
  for (const name of names) {
    const leaf = leaves[name];
    if (!TWG_LEAF_RE.test(name) || !isObj(leaf) || !hasExactly(leaf, ['options', 'positionals'])) return null;
    const { options, positionals } = leaf;
    if (!Array.isArray(options) || options.length > KIT_TWG_RECORD_LIMITS.options) return null;
    if (!options.every((o) => typeof o === 'string' && TWG_OPTION_RE.test(o))) return null;
    if (!isNat(positionals, KIT_TWG_RECORD_LIMITS.positionals)) return null;
    read[name] = { options: options.slice() as string[], positionals };
  }
  if (upgrade === null || upgrade === 'unmeasured') return { leaves: read, upgrade: 'unmeasured' };
  if (!isObj(upgrade) || !hasExactly(upgrade, ['exit', 'code', 'message'])) return null;
  const { exit, code, message } = upgrade;
  if (!isNat(exit, 255) || (code !== null && (typeof code !== 'string' || !TWG_CODE_RE.test(code)))) return null;
  if (typeof message !== 'string' || message.length > KIT_TWG_RECORD_LIMITS.messageChars || CONTROL.test(message)) return null;
  return { leaves: read, upgrade: { exit, code: code as string | null, message } };
}

function readTwgRecord(v: unknown): KitTwgRecord | null {
  if (!isObj(v) || !hasExactly(v, ['v', 'manifest', 'version', 'sha256', 'leaves', 'upgrade']) || v['v'] !== 1) return null;
  const { manifest, version, sha256 } = v;
  if (typeof manifest !== 'string' || !KIT_TWG_MANIFEST_RE.test(manifest)) return null;
  if (typeof version !== 'string' || !/^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$/.test(version)) return null;
  if (typeof sha256 !== 'string' || !HEX64.test(sha256)) return null;
  const measured = readTwgMeasured(v['leaves'], v['upgrade']);
  return measured === null ? null : { v: 1, manifest, version, sha256, ...measured };
}

/** THE ONE READER of a check: a value read, or `null` for any shape it does not accept, an extra field included. The listing
 *  must hold one line per entry, each under a listed package's `<name>/` prefix; its hash is not recomputed here (no
 *  `node:crypto` in L0): the server compares it where it may. `twg` is required under the Atlassian CLI's source name and
 *  refused under any other. */
export function readKitCheck(v: unknown): KitCheck | null {
  if (!isObj(v)) return null;
  const ofTwg = isObj(v['source']) && v['source']['name'] === KIT_TWG_SOURCE_NAME;
  if (!hasExactly(v, ['commit', 'source', 'packages', 'tarSha256', 'tarBytes', 'listing', 'listingSha256', ...(ofTwg ? ['twg'] : [])])) return null;
  const twg = ofTwg ? readTwgRecord(v['twg']) : undefined;
  if (twg === null) return null;
  const { commit, source, packages, tarSha256, tarBytes, listing, listingSha256 } = v;
  if (typeof commit !== 'string' || !HEX40.test(commit)) return null;
  if (!isObj(source) || !hasExactly(source, ['name', 'location'])) return null;
  if (typeof source['name'] !== 'string' || !KIT_STORE_NAME_RE.test(source['name'])) return null;
  if (!oneLine(source['location'], KIT_CHECK_LIMITS.fieldChars)) return null;
  if (!Array.isArray(packages) || packages.length < 1 || packages.length > KIT_CHECK_LIMITS.packages) return null;
  const pkgs: KitCheckedPackage[] = [];
  for (const p of packages) {
    const r = readCheckedPackage(p, source['name']);
    if (r === null || pkgs.some((q) => q.name === r.name)) return null;
    pkgs.push(r);
  }
  if (typeof tarSha256 !== 'string' || !HEX64.test(tarSha256) || !isNat(tarBytes)) return null;
  if (typeof listingSha256 !== 'string' || !HEX64.test(listingSha256)) return null;
  if (typeof listing !== 'string' || utf8Bytes(listing) > KIT_CHECK_LIMITS.listBytes) return null;
  if (listing !== '') {
    if (!listing.endsWith('\n')) return null;
    for (const ln of listing.slice(0, -1).split('\n')) {
      if (ln.length === 0 || ln.length > KIT_CHECK_LIMITS.lineChars || CONTROL.test(ln)) return null;
      if (!pkgs.some((p) => ln.startsWith(`${p.name}/`))) return null;
    }
  }
  return { commit, source: { name: source['name'], location: source['location'] as string }, packages: pkgs, tarSha256, tarBytes, listing, listingSha256, ...(twg === undefined ? {} : { twg }) };
}

const compareBytes = (a: string, b: string): number => {
  const x = utf8Encode(a); const y = utf8Encode(b);
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
  return x.length - y.length;
};

/** THE ONE DEFINITION of the listing's text. `perPackage` is each package's name and its tree's lines, `<path> <bytes>` and
 *  `<path> -> <target>` as `_kit_tree_listing` prints them (unprefixed). The text is each package's lines in `LC_ALL=C` order
 *  (by UTF-8 bytes), each prefixed `<name>/`, the packages in `LC_ALL=C` order of their names, every line ending `\n`; a tree
 *  of no lines adds nothing. The caller hashes it where `node:crypto` may be imported. */
export function kitListingText(perPackage: readonly { name: string; lines: readonly string[] }[]): string {
  let out = '';
  for (const p of [...perPackage].sort((a, b) => compareBytes(a.name, b.name))) {
    for (const ln of [...p.lines].sort(compareBytes)) out += `${p.name}/${ln}\n`;
  }
  return out;
}

// ─── The frames' words (read by shared/testbox.ts#readTestboxFrame) ──────────────────────────────────────────────────

/** Where a fetch is: refused (never queued), waiting, running, or ended. An ended fetch carries its check or a refusal. */
export type KitStateWord = 'refused' | 'queued' | 'running' | 'ended';
export const KIT_STATE_WORD_MAP: Record<KitStateWord, true> = { refused: true, queued: true, running: true, ended: true };
/** What the operator's Confirm or Decline asks the box to do with a checked install's tar (plan Decision 11). */
export type KitAct = 'release' | 'drop';
export const KIT_ACT_MAP: Record<KitAct, true> = { release: true, drop: true };
/** What the box did: `done`, `absent` (the install is gone), `mismatch` (a `release` whose hash is not the tar's). */
export type KitActOutcome = 'done' | 'absent' | 'mismatch';
export const KIT_ACT_OUTCOME_MAP: Record<KitActOutcome, true> = { done: true, absent: true, mismatch: true };

/** `kit.submit`: fetch and check one source, under a fresh install id (32 lowercase hex characters). */
export interface KitSubmit { readonly t: 'kit.submit'; readonly installId: string; readonly source: KitInstallSource }
/** `kit.state`: where the fetch is. `refusal` and `detail` only with a refusal; `check` only on `ended`, which carries a check
 *  or a refusal, never both and never neither. */
export interface KitStateFrame {
  readonly t: 'kit.state';
  readonly installId: string;
  readonly state: KitStateWord;
  readonly refusal: KitFetchRefusal | null;
  readonly detail: string | null;
  readonly check: KitCheck | null;
}
/** `kit.act`: release a checked install's tar for delivery (with its hash), or drop it (with none). */
export interface KitActFrame { readonly t: 'kit.act'; readonly installId: string; readonly act: KitAct; readonly tarSha256: string | null }
/** `kit.acted`: the box's answer to `kit.act`. `mismatch` only on a `release`. */
export interface KitActedFrame { readonly t: 'kit.acted'; readonly installId: string; readonly act: KitAct; readonly outcome: KitActOutcome }
