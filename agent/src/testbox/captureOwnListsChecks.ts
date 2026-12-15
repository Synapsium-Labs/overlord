// The own-lists recipe's clean checks (Overlord own lists W1c; spec `docs/superpowers/specs/2026-12-14-overlord-own-lists-capture-design.md`
// §3, checks 1 to 5). Two layers, kept apart:
//  - PURE DECIDERS (L1): one function per check, the data read in, one `OwnListsEvidence` out. Every one fails closed: a
//    read that did not happen, an absent folder, a non-directory and a link where a directory is expected are all "not clean".
//  - THIN READERS (L3) over a seam, {@link OwnListsFs}: they read the places and hand the data to the deciders. The production
//    seam, {@link nodeOwnListsFs}, is `node:fs` with lstat semantics (a link is never followed to make a place look clean),
//    reading the system's own paths (`/etc`, `/proc`) under one `sysRoot` so a test points them at a fixture.
//
// A detail is one line of at most 512 characters with no control character (the result reader's rule,
// `shared/ownListsResult.ts`), naming what was found: places relative to the capture directory or by their fixed system path,
// never an absolute home path; names of entries and keys, never a value an environment or a command line held.
import { lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { OWN_LISTS_AFTER_EXIT_ENTRIES, OWN_LISTS_CONFIG_FILE, OWN_LISTS_MANAGED_PATHS, OWN_LISTS_PARENT_SOURCES, OWN_LISTS_TMUX_MARKERS } from '../../../shared/ownListsLaunch.js';
import type { ReadFailure } from '../../../shared/agent-protocol.js';
import type { OwnListsCheck, OwnListsEvidence } from '../../../shared/ownListsResult.js';
import { CAPTURE_CD_DIR, type CapturePaths } from './capture.js';

// ── the seam ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** A directory's entry names, or why they could not be listed: `absent` (it is not there), `unreadable` (it is there but is not
 *  a directory, is a link, or cannot be listed): the read-failure vocabulary `shared/agent-protocol.ts#ReadFailure`, two words,
 *  so a caller never reads one as the other. */
export type Entries = readonly string[] | ReadFailure;

export interface OwnListsFs {
  /** The entry names of a directory; a link or a file where a directory is expected is `unreadable`. */
  entries(dir: string): Entries;
  /** Whether a name exists, by lstat (a link, dangling or not, exists); `unreadable` when that cannot be told. */
  exists(p: string): boolean | 'unreadable';
  /** {@link exists} for a system path (`/etc/...`), read under the seam's system root. */
  sysExists(p: string): boolean | 'unreadable';
  /** A path with every link resolved; null when it cannot be. */
  realpath(p: string): string | null;
  /** The words of `/proc/<pid>/cmdline` and the `KEY=value` entries of `/proc/<pid>/environ`; null when they cannot be read. */
  procArgv(pid: number): string[] | null;
  procEnv(pid: number): string[] | null;
}

const errCode = (e: unknown): string | undefined => (typeof e === 'object' && e !== null ? (e as { code?: string }).code : undefined);
const existsOf = (p: string): boolean | 'unreadable' => {
  try { lstatSync(p); return true; } catch (e) { const c = errCode(e); return c === 'ENOENT' || c === 'ENOTDIR' ? false : 'unreadable'; }
};
/** A NUL-separated `/proc` file as its words: the final terminator is not a word, an empty word between two is kept. */
const nulWords = (text: string): string[] => (text === '' ? [] : (text.endsWith('\0') ? text.slice(0, -1) : text).split('\0'));

/** The production seam on `node:fs`. `sysRoot` (default `/`) is the root of the system's own paths: {@link OwnListsFs.sysExists}
 *  and the `/proc` reads look under it, so a test hands it a fixture and never reads the real `/etc` or `/proc`. */
export function nodeOwnListsFs(sysRoot = '/'): OwnListsFs {
  const proc = (pid: number, file: string): string[] | null => {
    if (!Number.isSafeInteger(pid) || pid <= 0) return null;
    try { return nulWords(readFileSync(path.join(sysRoot, 'proc', String(pid), file), 'utf8')); } catch { return null; }
  };
  return {
    entries(dir) {
      try {
        if (!lstatSync(dir).isDirectory()) return 'unreadable';
        return readdirSync(dir);
      } catch (e) { return errCode(e) === 'ENOENT' ? 'absent' : 'unreadable'; }
    },
    exists: existsOf,
    sysExists: (p) => existsOf(path.join(sysRoot, p)),
    realpath(p) { try { return realpathSync(p); } catch { return null; } },
    procArgv: (pid) => proc(pid, 'cmdline'),
    procEnv: (pid) => proc(pid, 'environ'),
  };
}

// ── the words of a detail ────────────────────────────────────────────────────────────────────────────────────────

const DETAIL_MAX = 512;
const NAME_MAX = 64;
const LIST_MAX = 8;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/g;

/** One line for a detail: control characters made `?`, cut at 512 characters. */
function line(text: string): string {
  const plain = text.replace(CONTROL, '?');
  return plain.length <= DETAIL_MAX ? plain : `${plain.slice(0, DETAIL_MAX - 3)}...`;
}
/** Up to a few names, each cut short, then how many more. Names only: the caller never passes a value. */
function names(list: readonly string[]): string {
  const shown = list.slice(0, LIST_MAX).map((n) => (n.length > NAME_MAX ? `${n.slice(0, NAME_MAX)}...` : n));
  return `${shown.join(', ')}${list.length > LIST_MAX ? ` and ${list.length - LIST_MAX} more` : ''}`;
}
const ok = (check: OwnListsCheck): OwnListsEvidence => ({ check, clean: true, detail: null });
const no = (check: OwnListsCheck, detail: string): OwnListsEvidence => ({ check, clean: false, detail: line(detail) });
/** Why a folder's listing is no answer, in words; null when it is a list. */
const listed = (e: Entries): e is readonly string[] => typeof e !== 'string';
const unlisted = (e: ReadFailure, what: string): string => (e === 'absent' ? `${what} is absent` : `${what} cannot be listed (not a plain directory, or unreadable)`);
const sorted = (e: readonly string[]): string[] => [...e].sort();

// ── the deciders ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Check 1: HOME holds nothing. */
export function homeEmptyEvidence(home: Entries): OwnListsEvidence {
  if (!listed(home)) return no('home-empty', unlisted(home, 'the home folder'));
  return home.length === 0 ? ok('home-empty') : no('home-empty', `the home folder holds ${home.length} entr${home.length === 1 ? 'y' : 'ies'}: ${names(sorted(home))}`);
}

/** Check 1: before the launch the config folder holds exactly the one file the recipe wrote. */
export function configOnlyEvidence(config: Entries): OwnListsEvidence {
  if (!listed(config)) return no('config-only', unlisted(config, 'the config folder'));
  const extra = config.filter((n) => n !== OWN_LISTS_CONFIG_FILE);
  if (!config.includes(OWN_LISTS_CONFIG_FILE)) return no('config-only', `the config folder lacks ${OWN_LISTS_CONFIG_FILE}${extra.length > 0 ? ` and holds ${names(sorted(extra))}` : ''}`);
  if (config.length !== 1 || extra.length > 0) return no('config-only', `the config folder holds more than ${OWN_LISTS_CONFIG_FILE}: ${names(sorted(extra))}`);
  return ok('config-only');
}

/** Check 2: the work folder holds exactly what the runner made, the folder `sub`, itself empty. */
export function workFolderEvidence(work: Entries, sub: Entries): OwnListsEvidence {
  if (!listed(work)) return no('work-folder', unlisted(work, 'the work folder'));
  const extra = work.filter((n) => n !== CAPTURE_CD_DIR);
  if (!work.includes(CAPTURE_CD_DIR)) return no('work-folder', `the work folder lacks ${CAPTURE_CD_DIR}${extra.length > 0 ? ` and holds ${names(sorted(extra))}` : ''}`);
  if (extra.length > 0 || work.length !== 1) return no('work-folder', `the work folder holds more than ${CAPTURE_CD_DIR}: ${names(sorted(extra))}`);
  if (!listed(sub)) return no('work-folder', unlisted(sub, `work/${CAPTURE_CD_DIR}`));
  return sub.length === 0 ? ok('work-folder') : no('work-folder', `work/${CAPTURE_CD_DIR} holds ${names(sorted(sub))}`);
}

/** One parent source asked for: the place, relative to the capture directory, and whether it exists. */
export interface ParentProbe { readonly place: string; readonly found: boolean | 'unreadable' }

/** Check 2: no folder from the work folder up to the root holds a parent source. `null` (the real path could not be resolved) and an
 *  empty list (nothing was walked) are no answer, so not clean. */
export function parentsEvidence(probes: readonly ParentProbe[] | null): OwnListsEvidence {
  if (probes === null) return no('parents', 'the real path of the work folder or of the capture directory could not be resolved, so its parents were not read');
  if (probes.length === 0) return no('parents', 'no parent folder was read');
  const found = probes.filter((p) => p.found === true).map((p) => p.place);
  const unread = probes.filter((p) => p.found === 'unreadable').map((p) => p.place);
  if (found.length === 0 && unread.length === 0) return ok('parents');
  const parts: string[] = [];
  if (found.length > 0) parts.push(`a parent holds ${names(found)}`);
  if (unread.length > 0) parts.push(`cannot be read: ${names(unread)}`);
  return no('parents', parts.join('; '));
}

/** Check 3: neither managed settings path exists (a link counts as existing). Every path of {@link OWN_LISTS_MANAGED_PATHS}
 *  must have been asked: a probe list that leaves one out is not clean. */
export function managedSettingsEvidence(probes: readonly { readonly path: string; readonly exists: boolean | 'unreadable' }[]): OwnListsEvidence {
  const asked = (p: string) => probes.find((x) => x.path === p);
  const unasked = OWN_LISTS_MANAGED_PATHS.filter((p) => asked(p) === undefined);
  const present = OWN_LISTS_MANAGED_PATHS.filter((p) => asked(p)?.exists === true);
  const unread = OWN_LISTS_MANAGED_PATHS.filter((p) => asked(p)?.exists === 'unreadable');
  if (present.length === 0 && unread.length === 0 && unasked.length === 0) return ok('managed-settings');
  const parts: string[] = [];
  if (present.length > 0) parts.push(`exists: ${names(present)}`);
  if (unread.length > 0) parts.push(`cannot be read: ${names(unread)}`);
  if (unasked.length > 0) parts.push(`was not asked: ${names(unasked)}`);
  return no('managed-settings', `managed settings ${parts.join('; ')}`);
}

/** Check 5: after the exit the config folder holds none of the after-exit entries. */
export function configAfterExitEvidence(config: Entries): OwnListsEvidence {
  if (!listed(config)) return no('config-after-exit', unlisted(config, 'the config folder after the exit'));
  const held = OWN_LISTS_AFTER_EXIT_ENTRIES.filter((n) => config.includes(n));
  return held.length === 0 ? ok('config-after-exit') : no('config-after-exit', `the config folder holds ${names(held)} after the exit`);
}

/** Check 4: the build's command line equals the composed words, word for word. Names an index, never a word. */
export function processArgvEvidence(got: readonly string[] | null, expected: readonly string[]): OwnListsEvidence {
  if (got === null) return no('process-argv', 'the build\'s command line could not be read');
  if (got.length !== expected.length) return no('process-argv', `the build's command line has ${got.length} words, the composed one ${expected.length}`);
  const at = expected.findIndex((w, i) => got[i] !== w);
  return at === -1 ? ok('process-argv') : no('process-argv', `word ${at} of the build's command line differs from the composed one`);
}

/** Check 4: the build's environment is exactly the composed keys plus any subset of tmux's markers. Every composed key's value is
 *  equal, `TERM` excepted (tmux sets it, a marker), but `TERM` must be there; a missing key, an extra key, a differing value, a
 *  duplicate key and an entry that is no `KEY=value` are not clean. Names keys only, never a value. */
export function processEnvEvidence(got: readonly string[] | null, expected: readonly (readonly [string, string])[]): OwnListsEvidence {
  if (got === null) return no('process-env', 'the build\'s environment could not be read');
  const composed = new Map<string, string>(expected);
  const seen = new Map<string, string>();
  const duplicate = new Set<string>();
  let malformed = 0;
  for (const entry of got) {
    const eq = entry.indexOf('=');
    if (eq <= 0) { malformed++; continue; }
    const key = entry.slice(0, eq);
    if (seen.has(key)) duplicate.add(key);
    seen.set(key, entry.slice(eq + 1));
  }
  const missing = [...composed.keys()].filter((k) => !seen.has(k));
  const extra = [...seen.keys()].filter((k) => !composed.has(k) && !OWN_LISTS_TMUX_MARKERS.includes(k));
  const differing = [...composed].filter(([k, v]) => k !== 'TERM' && seen.has(k) && seen.get(k) !== v).map(([k]) => k);
  const parts: string[] = [];
  if (missing.length > 0) parts.push(`missing: ${names(missing)}`);
  if (extra.length > 0) parts.push(`extra: ${names(extra)}`);
  if (differing.length > 0) parts.push(`differing: ${names(differing)}`);
  if (duplicate.size > 0) parts.push(`duplicate: ${names([...duplicate])}`);
  if (malformed > 0) parts.push(`${malformed} entr${malformed === 1 ? 'y is' : 'ies are'} not KEY=value`);
  return parts.length === 0 ? ok('process-env') : no('process-env', `the build's environment differs from the composed one (${parts.join('; ')})`);
}

// ── the readers ──────────────────────────────────────────────────────────────────────────────────────────────────

/** The capture's places a check reads. */
export type OwnListsPlaces = Pick<CapturePaths, 'dir' | 'home' | 'config' | 'work' | 'cdDir'>;

/** The walk from the work folder's real path up to the root, asking each directory for each parent source through the seam. */
function parentProbes(p: OwnListsPlaces, fs: OwnListsFs): ParentProbe[] | null {
  const realWork = fs.realpath(p.work);
  const realDir = fs.realpath(p.dir);
  if (realWork === null || realDir === null) return null;
  const probes: ParentProbe[] = [];
  for (let dir = realWork; ; dir = path.dirname(dir)) {
    const rel = path.relative(realDir, dir);
    for (const src of OWN_LISTS_PARENT_SOURCES) probes.push({ place: rel === '' ? src : path.join(rel, src), found: fs.exists(path.join(dir, src)) });
    if (path.dirname(dir) === dir) return probes;
  }
}

/** Checks 1 to 3, before the launch, in the result's order: home-empty, config-only, work-folder, parents, managed-settings. */
export function beforeLaunchEvidence(p: OwnListsPlaces, fs: OwnListsFs): OwnListsEvidence[] {
  return [
    homeEmptyEvidence(fs.entries(p.home)),
    configOnlyEvidence(fs.entries(p.config)),
    workFolderEvidence(fs.entries(p.work), fs.entries(p.cdDir)),
    parentsEvidence(parentProbes(p, fs)),
    managedSettingsEvidence(OWN_LISTS_MANAGED_PATHS.map((m) => ({ path: m, exists: fs.sysExists(m) }))),
  ];
}

/** Check 5, after the exit. */
export function afterExitEvidence(p: OwnListsPlaces, fs: OwnListsFs): OwnListsEvidence {
  return configAfterExitEvidence(fs.entries(p.config));
}

export interface ProcessWait {
  /** How long the wait may last: REQUIRED, the timing contract's (`capture.ts#CaptureTimings.ownListsProcessMs`), so the bound
   *  has one copy. */
  readonly boundMs: number;
  readonly stepMs?: number;
  /** The clock and the sleep are the caller's, so a unit case runs the wait without waiting. */
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
}

/** Check 4, the build's process: waits, bounded, until the command line's first word is the build (the start program's exec has
 *  happened; before it the first word is that program's), then decides the environment and the command line, in the result's
 *  order. A pid of null, or a bound that passes first, answers both not clean and says so. */
export async function processEvidence(
  pid: number | null, expectedArgv: readonly string[], expectedEnv: readonly (readonly [string, string])[], fs: OwnListsFs, o: ProcessWait,
): Promise<[OwnListsEvidence, OwnListsEvidence]> {
  const both = (detail: string): [OwnListsEvidence, OwnListsEvidence] => [no('process-env', detail), no('process-argv', detail)];
  if (pid === null) return both('no process id was read for the build, so its environment and command line were not checked');
  const now = o.now ?? Date.now;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => { setTimeout(r, ms); }));
  const bound = o.boundMs;
  const until = now() + bound;
  let last = 'nothing readable';
  for (;;) {
    const argv = fs.procArgv(pid);
    if (argv !== null && argv.length > 0 && argv[0] === expectedArgv[0]) return [processEnvEvidence(fs.procEnv(pid), expectedEnv), processArgvEvidence(argv, expectedArgv)];
    last = argv === null ? 'its command line could not be read' : 'its first word was not the build\'s';
    if (now() >= until) return both(`the process did not become the build within ${bound} ms (last seen: ${last})`);
    await sleep(o.stepMs ?? 20);
  }
}
