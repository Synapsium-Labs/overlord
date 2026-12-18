// The own-lists recipe's RESULT (Overlord own lists W1b; spec `docs/superpowers/specs/2026-12-14-overlord-own-lists-capture-design.md`
// §4.2 and §4.3). Ring L0, context C3 (Session Conversation): pure vocabulary and ONE reader, imports only `./` siblings
// (`fleetRoles.ts`, `overlord-sandbox.ts`, `recipeHash.ts` for `fnv1a`, `ownListsLaunch.ts` for the recipe's named
// parts) and nothing from `node:*`, because the test box's agent and the front end both pull it in. The graph is acyclic:
// `ownListsLaunch.ts` imports nothing, and `ownListsTranscript.ts` imports this file, never the reverse.
//
// The recipe's version is declared here (its shape) and computed here (`ownListsRecipeVersionOf`, W1c).
// A result is what a test box sends back after it ran a surfaced role's launch row on a Claude Code build and read the
// transcript's start attachments: the two name lists (skills, agents) and the built-in agent types, with the checks that say
// the list is the role's own and nothing else's. Modelled on `deliveryResult.ts#readDeliveryCaptureResult`.
//
// IT NEVER TOUCHES BUILD TRUST: an own-lists result is never a `BuildCaptureResult` and decides nothing by itself.
import { FLEET_ROLES, FLEET_ROLE_NAMES, type FleetRole } from './fleetRoles.js';
import {
  OWN_LISTS_ADDED_NAMES, OWN_LISTS_AFTER_EXIT_ENTRIES, OWN_LISTS_CONFIG_FILE, OWN_LISTS_MANAGED_PATHS, OWN_LISTS_PARENT_SOURCES,
  OWN_LISTS_SWITCHES, OWN_LISTS_TMUX_MARKERS, ownListsArgvFingerprint,
} from './ownListsLaunch.js';
import { START_LOADS_MAX_LIST } from './overlord-sandbox.js';
import { fnv1a } from './recipeHash.js';

/** The roles an own-lists capture is for: the fleet roles with a launch surface (`FLEET_ROLES`'s `launchProfile.surface`),
 *  DERIVED from the table, never a hand list. */
export const OWN_LISTS_ROLES: readonly FleetRole[] = FLEET_ROLE_NAMES.filter((r) => FLEET_ROLES[r].launchProfile.surface !== null);
export const isOwnListsRole = (v: unknown): v is FleetRole => typeof v === 'string' && (OWN_LISTS_ROLES as readonly string[]).includes(v);

/** The recipe's word. `listed`: every check clean, the two lists read. `unclean`: a clean check failed, no names sent.
 *  `plugin-name`: a `plugin:`-shaped skill or a non-empty `builtInPluginTypes` was seen, so the list is refused and no names
 *  are sent. `unmeasured`: the transcript could not be read, no names sent. */
export type OwnListsWord = 'listed' | 'unclean' | 'plugin-name' | 'unmeasured';
export const OWN_LISTS_WORD_MAP: Record<OwnListsWord, true> = { listed: true, unclean: true, 'plugin-name': true, unmeasured: true };
export const OWN_LISTS_WORDS: readonly OwnListsWord[] = Object.keys(OWN_LISTS_WORD_MAP) as OwnListsWord[];

/** The checks that say a list is the role's own (spec §3, checks 1 to 5), in the order the recipe runs them. Three of the five
 *  split, which makes the eight entries: check 1 into `home-empty` and `config-only`, check 2 into `work-folder` and
 *  `parents`, and check 4 into `process-env` and `process-argv`. */
export type OwnListsCheck = 'home-empty' | 'config-only' | 'work-folder' | 'parents' | 'managed-settings' | 'process-env' | 'process-argv' | 'config-after-exit';
export const OWN_LISTS_CHECK_MAP: Record<OwnListsCheck, true> = {
  'home-empty': true, 'config-only': true, 'work-folder': true, parents: true, 'managed-settings': true,
  'process-env': true, 'process-argv': true, 'config-after-exit': true,
};
export const OWN_LISTS_CHECKS: readonly OwnListsCheck[] = Object.keys(OWN_LISTS_CHECK_MAP) as OwnListsCheck[];

/** One check's evidence: whether it read clean, and one line of what it found (null when it has nothing to add). */
export interface OwnListsEvidence {
  readonly check: OwnListsCheck;
  readonly clean: boolean;
  readonly detail: string | null;
}

/** The recipe version's shape: 16 lowercase hex characters, computed by {@link ownListsRecipeVersionOf}. */
export const OWN_LISTS_VERSION_SHAPE = /^[0-9a-f]{16}$/;

/** What the recipe's version covers: the checks, the switches and names the box adds, the tmux markers, the named places
 *  of the clean checks and the argv grammar's fingerprint. */
export interface OwnListsVersionParts {
  readonly checks: readonly string[];
  readonly switches: readonly (readonly [string, string])[];
  readonly addedNames: readonly string[];
  readonly tmuxMarkers: readonly string[];
  readonly managedPaths: readonly string[];
  readonly parentSources: readonly string[];
  readonly configFile: string;
  readonly afterExitEntries: readonly string[];
  readonly argv: string;
}

/** The parts of THIS release's recipe, each read from its one owner. */
export function ownListsVersionParts(): OwnListsVersionParts {
  return {
    checks: OWN_LISTS_CHECKS, switches: OWN_LISTS_SWITCHES, addedNames: OWN_LISTS_ADDED_NAMES, tmuxMarkers: OWN_LISTS_TMUX_MARKERS,
    managedPaths: OWN_LISTS_MANAGED_PATHS, parentSources: OWN_LISTS_PARENT_SOURCES, configFile: OWN_LISTS_CONFIG_FILE,
    afterExitEntries: OWN_LISTS_AFTER_EXIT_ENTRIES, argv: ownListsArgvFingerprint(),
  };
}

/** The recipe's version: 16 hex characters, two FNV-1a passes (as `deliveryCapture.ts#deliveryRecipeVersionOf` builds its)
 *  over one JSON text of every part. A change to any of them is a new recipe, so the lane measures a build again. */
export function ownListsRecipeVersionOf(parts: OwnListsVersionParts = ownListsVersionParts()): string {
  const text = JSON.stringify({
    checks: parts.checks, switches: parts.switches, addedNames: parts.addedNames, tmuxMarkers: parts.tmuxMarkers,
    managedPaths: parts.managedPaths, parentSources: parts.parentSources, configFile: parts.configFile,
    afterExitEntries: parts.afterExitEntries, argv: parts.argv,
  });
  const hex = (n: number): string => n.toString(16).padStart(8, '0');
  return hex(fnv1a(text, 0x811c9dc5)) + hex(fnv1a(text, 0x9e3779b9));
}
export const ownListsRecipeVersion: string = ownListsRecipeVersionOf();
/** A launch row's digest: 64 lowercase hex, the sha256 of the role's `launchRowTextOf` row the box ran. */
const DIGEST_SHAPE = /^[0-9a-f]{64}$/;

/** An own-lists capture's result. `version` is the recipe's, `build` the Claude Code build it ran, `role` the surfaced role
 *  whose row it ran, `digest` the sha256 of that row's text (the server compares it with its own `launchDigestOf`). The
 *  three lists are arrays only under `listed`; every other word sends no names. */
export interface OwnListsCaptureResult {
  readonly recipe: 'own-lists';
  readonly version: string;
  readonly build: string;
  readonly role: FleetRole;
  readonly digest: string;
  readonly word: OwnListsWord;
  readonly skills: readonly string[] | null;
  readonly agents: readonly string[] | null;
  readonly builtInTypes: readonly string[] | null;
  readonly evidence: readonly OwnListsEvidence[];
  readonly detail: string | null;
}

/** The longest name a list may carry, in characters. A list is capped at {@link START_LOADS_MAX_LIST}, the loads report's own. */
export const OWN_LISTS_NAME_MAX = 128;
/** The longest `detail` line, in characters. */
const DETAIL_MAX = 512;

/** THE ONE plugin rule: a plugin's skill carries a `<plugin>:` prefix (load-path.md M8 measured `rig-plugin:w0-plugin-cmd`), so
 *  any colon reads as a plugin name, which fails closed. */
export const isPluginShapedName = (name: string): boolean => name.includes(':');

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const has = <T extends string>(map: Record<T, true>, v: unknown): v is T => typeof v === 'string' && Object.prototype.hasOwnProperty.call(map, v);
const keysAre = (o: Obj, keys: readonly string[]): boolean => Object.keys(o).sort().join() === [...keys].sort().join();
const CONTROL = /[\u0000-\u001f\u007f]/;

/** A name: a non-empty string of at most {@link OWN_LISTS_NAME_MAX} characters with no control character. */
const isName = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= OWN_LISTS_NAME_MAX && !CONTROL.test(v);
/** A detail line: null, or 1 to 512 characters with no control character. */
const isDetail = (v: unknown): v is string | null => v === null || (typeof v === 'string' && v.length > 0 && v.length <= DETAIL_MAX && !CONTROL.test(v));

/** THE ONE string order of a list: by code point, which is jq's order and the transcript reader's (`ownListsTranscript.ts`),
 *  not JavaScript's default (UTF-16 code units), which puts a character above U+FFFF before one in U+E000..U+FFFF. */
export function compareCodePoints(a: string, b: string): number {
  const x = Array.from(a);
  const y = Array.from(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = x[i]!.codePointAt(0)! - y[i]!.codePointAt(0)!;
    if (d !== 0) return d;
  }
  return x.length - y.length;
}

/** THE ONE list rule: within the cap ({@link START_LOADS_MAX_LIST}), each a name (1 to {@link OWN_LISTS_NAME_MAX} characters,
 *  no control character), strictly ascending by {@link compareCodePoints}, so no duplicate. The reader applies it to what it
 *  receives and the box applies it to what it is about to send, so the box never sends a list the server reads as null. */
export function ownListsListSendable(list: unknown): boolean {
  if (!Array.isArray(list) || list.length > START_LOADS_MAX_LIST) return false;
  for (let i = 0; i < list.length; i++) {
    const x: unknown = list[i];
    if (!isName(x) || (i > 0 && !(compareCodePoints(list[i - 1] as string, x) < 0))) return false;
  }
  return true;
}

/** A list of names under {@link ownListsListSendable}, copied; null when it is not one. */
const readNames = (v: unknown): string[] | null => (ownListsListSendable(v) ? [...(v as string[])] : null);

const EVIDENCE_KEYS = ['check', 'clean', 'detail'];
/** The evidence: entries of exactly their three keys, a known check each, no check twice. */
function readEvidence(v: unknown): OwnListsEvidence[] | null {
  if (!Array.isArray(v) || v.length > OWN_LISTS_CHECKS.length) return null;
  const out: OwnListsEvidence[] = [];
  for (const x of v as unknown[]) {
    if (!isObj(x) || !keysAre(x, EVIDENCE_KEYS)) return null;
    const { check, clean, detail } = x;
    if (!has(OWN_LISTS_CHECK_MAP, check) || typeof clean !== 'boolean' || !isDetail(detail)) return null;
    if (out.some((e) => e.check === check)) return null;
    out.push({ check, clean, detail });
  }
  return out;
}

/** THE ONE rule "every check of {@link OWN_LISTS_CHECKS} is named once and clean": every entry read clean, and each check is
 *  named by exactly one entry, so no check is missing or named twice (an entry of another check is refused by both readers
 *  before it gets here: the result reader's `readEvidence` and the store's `evidenceList`). The result reader already
 *  refuses a check named twice (`readEvidence`); a stored row is re-checked by this rule alone (`ownListsServedOf`, M3), so the
 *  rule holds the whole of it (review 6176 F5: "some clean entry per check" served a check named once unclean, once clean). */
export function everyOwnListsCheckClean(evidence: readonly OwnListsEvidence[]): boolean {
  return evidence.every((e) => e.clean) && OWN_LISTS_CHECKS.every((c) => evidence.filter((e) => e.check === c).length === 1);
}

const RESULT_KEYS = ['recipe', 'version', 'build', 'role', 'digest', 'word', 'skills', 'agents', 'builtInTypes', 'evidence', 'detail'];

/** THE ONE READER of an own-lists capture's result, for the `build` and `role` asked. `null`: no answer to trust. It reads
 *  exactly the eleven keys, the recipe echoed, a version of its shape, the build and role asked (the role one with a launch
 *  surface), a digest of its shape, a word, and the word's own rules:
 *  - `listed`: the three lists are sorted, duplicate-free arrays of names within the cap, no skill plugin-shaped; every check
 *    of {@link OWN_LISTS_CHECKS} is named once and clean; `detail` is null;
 *  - `plugin-name`: no lists; every check named once and clean (the refusal is the names', not a check's);
 *  - `unclean`: no lists; at least one check not clean;
 *  - `unmeasured`: no lists.
 *  It returns a fresh object, never the raw input. */
export function readOwnListsCaptureResult(raw: unknown, build: string, role: string): OwnListsCaptureResult | null {
  if (!isObj(raw) || !keysAre(raw, RESULT_KEYS)) return null;
  if (raw['recipe'] !== 'own-lists' || raw['build'] !== build || raw['role'] !== role || !isOwnListsRole(role)) return null;
  const { version, digest, word, detail } = raw;
  if (typeof version !== 'string' || !OWN_LISTS_VERSION_SHAPE.test(version) || typeof digest !== 'string' || !DIGEST_SHAPE.test(digest)) return null;
  if (!has(OWN_LISTS_WORD_MAP, word) || !isDetail(detail)) return null;
  const evidence = readEvidence(raw['evidence']);
  if (evidence === null) return null;
  const everyCheckClean = (): boolean => everyOwnListsCheckClean(evidence);
  const head = { recipe: 'own-lists' as const, version, build, role, digest, word, evidence, detail };
  if (word === 'listed') {
    const skills = readNames(raw['skills']);
    const agents = readNames(raw['agents']);
    const builtInTypes = readNames(raw['builtInTypes']);
    if (skills === null || agents === null || builtInTypes === null || skills.some(isPluginShapedName)) return null;
    if (!everyCheckClean() || detail !== null) return null;
    return { ...head, skills, agents, builtInTypes };
  }
  if (raw['skills'] !== null || raw['agents'] !== null || raw['builtInTypes'] !== null) return null;
  if (word === 'plugin-name' && !everyCheckClean()) return null;
  if (word === 'unclean' && !evidence.some((e) => !e.clean)) return null;
  return { ...head, skills: null, agents: null, builtInTypes: null };
}

/** THE ONE test of "the box answered this job with a result whose shape this side's reader refuses (most likely
 *  another release's shape, though a box-side fault in the same release meets the same test)": `raw` is an object that names the own-lists recipe, the `build` and the `role` asked, and
 *  {@link readOwnListsCaptureResult} answers null for it. A result naming another build or role, or not naming the recipe, is
 *  not unread: it is no answer to this job, a fault as ever. */
export function ownListsResultUnread(raw: unknown, build: string, role: string): boolean {
  if (!isObj(raw) || raw['recipe'] !== 'own-lists' || raw['build'] !== build || raw['role'] !== role) return false;
  return readOwnListsCaptureResult(raw, build, role) === null;
}
