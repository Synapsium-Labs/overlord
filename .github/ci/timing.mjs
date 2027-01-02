// Timing checks run alone (issue #3589; docs/superpowers/specs/2026-12-23-ci-timing-isolation-design.md).
//
// A timing check holds one measured cost to a ratio of another. Beside other test files a heavy neighbour slows one of
// the two more than the other, and a correct change fails. So each server shard runs its timing files in a step of
// their own, after Test, one at a time (ci.yml's `Timing`), and a judge refuses the shard unless every named case ran
// and passed. This module is the list's one reader and holds the three decisions; `retry.mjs` is their command line
// (its `quarantine` split and its `timing` judge), and the planners (`select.mjs`, `fast-plan.mjs`) cost with it.
// The browser shards do the same with a list of their own (issue #4660;
// docs/superpowers/specs/2026-12-23-ci-browser-timing-design.md), whose checks hold a cost to a fixed limit.
//
// The lists are `server/test/timing-files.json` and `pwa/browser/timing-files.json` (`TIMING_LISTS`), beside the tests
// they name, in one format:
//
//   [{ "file": "server/test/x.test.ts",
//      "cases": [{ "pattern": "> a case's name$",
//                  "allowedSkip": { "when": { "env": "NAME", "isNot": "1" }, "reason": "…" } }] }]
//
// A `pattern` is a regular expression over a case's full name, its suites and title joined by " > ". `allowedSkip` is
// optional: the case may report a skip while the environment variable `when.env` is anything but `when.isNot`.
//
// NO LIST means no timing files, and every shard runs as if this module were not here. A list that is there but cannot
// be read, does not parse or breaks a rule below THROWS: read as empty, it would put the timing checks back beside
// their neighbours, or drop their required result, and say nothing.
//
// Side-effect free, like `quarantine.mjs`, so a planner can import it.
import { lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { quarantinedFiles } from './quarantine.mjs';

/**
 * The packages that may have a timing list, by `retry.mjs`'s package name: where each list lives, repo-relative, and the
 * files it may name. The pwa and browser shards share a directory, so the name decides, never the directory.
 */
export const TIMING_LISTS = Object.freeze({
  server: { list: 'server/test/timing-files.json', names: /^server\/test\/\S+\.test\.ts$/, shape: 'server/test/….test.ts' },
  browser: { list: 'pwa/browser/timing-files.json', names: /^pwa\/browser\/\S+\.browser\.test\.tsx?$/, shape: 'pwa/browser/….browser.test.ts(x)' },
});
/** The server's list, which the shard planners cost with. */
export const TIMING_LIST = TIMING_LISTS.server.list;

/**
 * @typedef {{ when: { env: string, isNot: string }, reason: string }} AllowedSkip
 * @typedef {{ pattern: string, allowedSkip?: AllowedSkip }} TimingCase
 * @typedef {{ file: string, cases: TimingCase[] }} TimingEntry
 * @typedef {{ name: string, state?: string, cases?: Array<{ name: string, state: string }> }} TimedResult
 * @typedef {keyof typeof TIMING_LISTS} TimingPackage
 */

/** @param {unknown} v @returns {v is Record<string, unknown>} */
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
/** @param {unknown} v @returns {v is string} */
const isText = (v) => typeof v === 'string' && v.trim() !== '';
/** Whether `v` has exactly these keys. @param {Record<string, unknown>} v @param {string[]} keys */
const hasOnly = (v, keys) => Object.keys(v).length === keys.length && keys.every((k) => k in v);

/** @param {unknown} c @returns {string | null} what is wrong with one case, or null */
function caseProblem(c) {
  if (!isObject(c) || !isText(c.pattern)) return 'a case with no pattern';
  try { new RegExp(c.pattern); } catch { return `a pattern that is no regular expression: ${c.pattern}`; }
  if (!('allowedSkip' in c)) return null;
  const skip = c.allowedSkip;
  // The condition is exact: a key this reader does not know would be a condition nobody checks.
  if (!isObject(skip) || !hasOnly(skip, ['when', 'reason']) || !isText(skip.reason) || !isObject(skip.when)
    || !hasOnly(skip.when, ['env', 'isNot']) || !isText(skip.when.env) || typeof skip.when.isNot !== 'string') {
    return `an allowedSkip that is not { when: { env, isNot }, reason }: ${c.pattern}`;
  }
  return null;
}

/**
 * Every rule `pkg`'s list breaks, one line each; empty when it holds.
 * @param {unknown} list @param {TimingPackage} [pkg] @returns {string[]}
 */
export function timingListProblems(list, pkg = 'server') {
  const { names, shape } = TIMING_LISTS[pkg];
  if (!Array.isArray(list)) return ['not a JSON array'];
  /** @type {string[]} */
  const problems = [];
  const seen = new Set();
  list.forEach((e, i) => {
    const at = `entry ${i + 1}`;
    if (!isObject(e) || typeof e.file !== 'string' || !names.test(e.file)) {
      problems.push(`${at}: file is not a ${shape} path`);
      return;
    }
    if (seen.has(e.file)) problems.push(`${at}: ${e.file} is listed twice`);
    seen.add(e.file);
    if (!Array.isArray(e.cases) || e.cases.length === 0) { problems.push(`${at}: ${e.file} names no case`); return; }
    for (const c of e.cases) {
      const problem = caseProblem(c);
      if (problem !== null) problems.push(`${at}: ${e.file} has ${problem}`);
    }
  });
  return problems;
}

/**
 * `pkg`'s list, in `file`. Only a path that is not there reads as empty (above); a link to nothing is there, and throws.
 * @param {string} file @param {TimingPackage} [pkg] @returns {TimingEntry[]}
 */
export function readTimingList(file, pkg = 'server') {
  if (lstatSync(file, { throwIfNoEntry: false }) === undefined) return [];
  /** @type {unknown} */
  let list;
  try { list = JSON.parse(readFileSync(file, 'utf8')); } catch (e) {
    throw new Error(`the timing list ${file} could not be read: ${e instanceof Error ? e.message : String(e)}`);
  }
  const problems = timingListProblems(list, pkg);
  if (problems.length > 0) throw new Error(`the timing list ${file} is malformed: ${problems.join('; ')}`);
  return /** @type {TimingEntry[]} */ (list);
}

/**
 * The files a planner charges as solo: each holds its runner alone, so it costs its time on every worker
 * (`planShards`). The timing files, and the quarantined files in force on `day`; a file on both lists is charged once.
 * @param {string} repoDir @param {string} day @returns {Set<string>}
 */
export function soloFiles(repoDir, day) {
  return new Set([...quarantinedFiles(repoDir, day), ...readTimingList(path.join(repoDir, TIMING_LIST)).map((e) => e.file)]);
}

/**
 * One shard's files, each to one step. `held` are the quarantined files in force and `timing` the timing files; a file
 * on both is held, so while its entry stands it runs in the step that cannot fail the job, and once it expires it is a
 * required timing check with no edit.
 *
 * A packed shard's list is its own, so it runs every one of them. With no durations every shard is given the WHOLE list
 * and vitest's `i/n` (`shard`), which partitions the Test files; the held and timing files run without `--shard`, so
 * they are dealt out here instead: together, in sorted order, file k to shard ((k - 1) mod n) + 1. Every shard computes
 * the same deal, so no such file runs twice or nowhere.
 *
 * @param {{ files: string[], held: ReadonlySet<string>, timing: ReadonlySet<string>, shard: string | null }} o
 * @returns {{ test: string[], timing: string[], held: string[] }}
 */
export function splitShard({ files, held, timing, shard }) {
  const alone = files.filter((f) => held.has(f) || timing.has(f));
  let mine = alone;
  if (shard !== null) {
    const [, i, n] = (/^([1-9]\d*)\/([1-9]\d*)$/.exec(shard) ?? []).map(Number);
    if (i === undefined || n === undefined || i > n) throw new Error(`a shard is i/n with 1 <= i <= n, not ${JSON.stringify(shard)}`);
    mine = [...alone].sort().filter((_, k) => (k % n) + 1 === i);
  }
  const aloneSet = new Set(alone);
  return {
    test: files.filter((f) => !aloneSet.has(f)),
    timing: mine.filter((f) => !held.has(f)),
    held: mine.filter((f) => held.has(f)),
  };
}

/**
 * The same for a shard whose vitest finds its own files (the pwa and browser shards), so Test is told what to leave out
 * instead of what to run: every held and every timing file, on every shard, or another shard's Test would run it too.
 * The held files stay whole on every shard, because their step passes vitest `--shard`; the Timing step does not, so the
 * timing files that are not held are dealt here, by `splitShard`'s rule.
 *
 * @param {{ held: string[], timing: string[], shard: string | null }} o
 * @returns {{ held: string[], timing: string[], exclude: string[] }}
 */
export function splitFound({ held, timing, shard }) {
  const due = timing.filter((f) => !held.includes(f));
  return {
    held,
    timing: splitShard({ files: due, held: new Set(), timing: new Set(due), shard }).timing,
    exclude: [...held, ...due],
  };
}

/**
 * Why the Timing step's report does not clear `files`, one line each naming the file; empty when it does. A file is
 * clear when it reported `pass` and each of its named cases was reported and passed. Passing cases elsewhere in it hide
 * nothing. A reported skip is let through only where the list records one and its condition holds in `env`, which must
 * be the environment the Timing step ran in; a case that no name matched is never let through, whatever it records.
 *
 * @param {{ files: string[], list: TimingEntry[], results: TimedResult[], env: Record<string, string | undefined> }} o
 *   `files` and `results[].name` repo-relative
 * @returns {string[]}
 */
export function judgeTiming({ files, list, results, env }) {
  const cases = new Map(list.map((e) => [e.file, e.cases]));
  return files.flatMap((file) => {
    const named = cases.get(file);
    if (named === undefined) return [`${file}: not on the timing list, so no case of it is named`];
    const own = results.filter((r) => r.name === file);
    if (own.length === 0) return [`${file}: no result; the Timing step did not run it, or was cut off`];
    const state = own.find((r) => r.state !== 'pass')?.state;
    if (own.some((r) => r.state !== 'pass')) return [`${file}: ${state ?? 'no state'}`];
    const reported = own.flatMap((r) => (Array.isArray(r.cases) ? r.cases : []));
    return named.flatMap(({ pattern, allowedSkip }) => {
      const hits = reported.filter((c) => typeof c.name === 'string' && new RegExp(pattern).test(c.name));
      if (hits.length === 0) return [`${file}: no reported case matches ${pattern}`];
      const maySkip = allowedSkip !== undefined && env[allowedSkip.when.env] !== allowedSkip.when.isNot;
      return hits.filter((c) => c.state !== 'pass' && !(c.state === 'skip' && maySkip)).map((c) => `${file}: ${c.state}: ${c.name}`);
    });
  });
}
