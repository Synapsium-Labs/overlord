// The own-lists recipe's RESULT (Overlord own lists W1b; spec `docs/superpowers/specs/2026-12-14-overlord-own-lists-capture-design.md`
// §4.2 and §4.3). Ring L0, context C3 (Session Conversation): pure vocabulary and ONE reader, imports only `./` siblings
// (`fleetRoles.ts`, `overlord-sandbox.ts`) and nothing from `node:*`, because the test box's agent and the front end both pull it in.
//
// The recipe's version is declared here (its shape) and COMPUTED by W1c, the capture runner's wave; this file never computes
// it. A result is what a test box sends back after it ran a surfaced role's launch row on a Claude Code build and read the
// transcript's start attachments: the two name lists (skills, agents) and the built-in agent types, with the checks that say
// the list is the role's own and nothing else's. Modelled on `deliveryResult.ts#readDeliveryCaptureResult`.
//
// IT NEVER TOUCHES BUILD TRUST: an own-lists result is never a `BuildCaptureResult` and decides nothing by itself.
import { FLEET_ROLES, FLEET_ROLE_NAMES, type FleetRole } from './fleetRoles.js';
import { START_LOADS_MAX_LIST } from './overlord-sandbox.js';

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

/** The checks that say a list is the role's own (spec §3, checks 1 to 5; check 4 is two entries), in the order the recipe runs them. */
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

/** The recipe version's shape: 16 lowercase hex characters, computed by W1c. */
export const OWN_LISTS_VERSION_SHAPE = /^[0-9a-f]{16}$/;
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

/** A list of names: within the cap, each a name, sorted ascending (default string order) and strictly so, so no duplicate. */
function readNames(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length > START_LOADS_MAX_LIST) return null;
  const out: string[] = [];
  for (const x of v as unknown[]) {
    if (!isName(x) || (out.length > 0 && !(out[out.length - 1]! < x))) return null;
    out.push(x);
  }
  return out;
}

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
  const everyCheckClean = (): boolean => OWN_LISTS_CHECKS.every((c) => evidence.some((e) => e.check === c && e.clean));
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
