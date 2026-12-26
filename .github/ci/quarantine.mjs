// The quarantine list's one reader (D-9878). `retry.mjs` decides with it at a shard (which files leave the Test step and
// run in the non-blocking `Quarantined files` step), and the server shard planners (`select.mjs`, `fast-plan.mjs`) cost
// with it, through `timing.mjs` `soloFiles`: a quarantined file runs alone after the Test step, so `planShards` charges
// it as a `solo` file. Both read the same list on the same UTC day (`listDay`), so the file a plan charged alone is the
// file the shard runs alone.
//
// Side-effect free, unlike `retry.mjs`, which sets a failing exit code the moment it loads (it fails closed), so a
// planner can import this one.
import { readFileSync } from 'node:fs';
import path from 'node:path';

/** The entries in force on `today`: an entry holds through its `expires` day, and is ignored after it.
 *  @template {{ expires: string }} E @param {E[]} quarantine @param {string} today @returns {E[]} */
export function activeQuarantine(quarantine, today) {
  return quarantine.filter((e) => today <= e.expires);
}

/** Today's UTC day, `YYYY-MM-DD`. */
export const utcToday = () => new Date().toISOString().slice(0, 10);

/**
 * The day to read the list on. `select.mjs` decides it once a run and hands it on, so a run that crosses midnight
 * splits by the day it was planned on; with none given it is today. A day that was given and is no day throws: the
 * empty text a lost job output leaves sorts before every `expires`, and would hold every entry for ever.
 * @param {string} [day] @returns {string}
 */
export function listDay(day) {
  if (day === undefined) return utcToday();
  const ms = /^\d{4}-\d\d-\d\d$/.test(day) ? Date.parse(`${day}T00:00:00Z`) : Number.NaN;
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== day) throw new Error(`the day must be YYYY-MM-DD, got ${JSON.stringify(day)}`);
  return day;
}

/**
 * The files a planner charges as solo: the active entries of `<repoDir>/.github/ci/quarantine.json`, repo-relative.
 * A tree with no list (a fixture repository) quarantines nothing; a list that is there but cannot be read or parsed
 * throws, because planning as if nothing were quarantined is the mispacking this reader exists to prevent.
 *
 * @param {string} repoDir @param {string} [today] @returns {Set<string>}
 */
export function quarantinedFiles(repoDir, today = utcToday()) {
  let text;
  try {
    text = readFileSync(path.join(repoDir, '.github', 'ci', 'quarantine.json'), 'utf8');
  } catch (e) {
    if (/** @type {{ code?: string }} */ (e)?.code === 'ENOENT') return new Set();
    throw e;
  }
  const entries = JSON.parse(text);
  if (!Array.isArray(entries)) throw new Error('quarantine.json is not a JSON array');
  return new Set(activeQuarantine(entries, today).map((e) => e.file));
}
