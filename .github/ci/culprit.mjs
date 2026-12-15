// The culprit finder (fast-merge plan PR 4, spec §7): when a post-merge verify run on `main` goes red, which merge broke
// it? `culprit.yml` triages the failed run, bisects the batch of merges since the last verified head, and decides here.
// REPORT ONLY in this pull request: nothing reverts (PR 5 adds the revert job behind `AUTO_REVERT`, and `mayRevert` is
// the rule it will ask).
//
// The deciders are pure and take only values the jobs measured (spec §7.2: "the decider reads values the jobs measured
// and decides nothing else"); every row of the spec's table is a case in server/test/ci-culprit.test.ts. The CLI below
// only reads git and the REST API, and writes outputs, a summary and the verdict artifact.
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { VERIFY_JOB, apiList, PER_PAGE } from './main-artifact.mjs';
import { verifyReport } from './verdict.mjs';

/** The most commits one round bisects (spec §7.1: a longer batch is bisected in rounds of 8). */
export const MAX_BATCH = 8;
/** The most reverts one batch may open (plan 4.1). */
export const MAX_REVERTS = 2;

/**
 * @typedef {{ sha: string, failing: string[], isRevert: boolean, touchesCi: boolean, gapBefore: number }} Answer
 *   One bisected commit, oldest first: the files that failed BOTH times there, what the commit is, and how many
 *   first-parent commits the round skipped just before it (0 when it follows the previous answer directly).
 * @typedef {{ sha: string, files: string[], held: string | null }} Group
 * @typedef {{ kind: 'culprit' | 'flake' | 'pre-existing' | 'ambiguous' | 'held', groups: Group[], flaky: string[],
 *   preExisting: string[], ambiguous: string[], reason: string }} Verdict
 */

/**
 * The commits a round bisects. `firstParents` is the first-parent line after `lastVerified` (exclusive) to `head`
 * (inclusive), oldest first (`git rev-list --first-parent --reverse lastVerified..head`); `main` takes squash merges, so
 * each is one pull request. Up to MAX_BATCH it is every commit; past it, MAX_BATCH evenly spaced commits with `head`
 * always last, and `gaps[i]` counts the commits skipped just before `commits[i]`. No verified head, or a line that does
 * not end at `head`, gives no batch: the caller reports that, and decides nothing.
 *
 * @param {{ lastVerified: string | null, head: string, firstParents: string[] }} args
 * @returns {{ commits: string[], gaps: number[] }}
 */
export function batchCommits({ lastVerified, head, firstParents }) {
  if (!lastVerified || firstParents.length === 0 || firstParents.at(-1) !== head) return { commits: [], gaps: [] };
  const n = firstParents.length;
  if (n <= MAX_BATCH) return { commits: [...firstParents], gaps: firstParents.map(() => 0) };
  const idx = Array.from({ length: MAX_BATCH }, (_, i) => Math.ceil(((i + 1) * n) / MAX_BATCH) - 1);
  return { commits: idx.map((i) => firstParents[i]), gaps: idx.map((i, k) => i - (k === 0 ? 0 : idx[k - 1] + 1)) };
}

/**
 * The verdict (spec §7.2), from the files the verify run left red, the batch's parent (its failing files, or null
 * when there is no verified parent) and the bisect's answers, oldest first.
 *
 * - A file failing at the parent, or no verified parent: `pre-existing` (the decisive row: never `culprit`).
 * - Per file, the commits it failed at must be a suffix of the batch (fails from one commit on, the head included);
 *   anything else, or a file the bisect has no answer for, is `ambiguous`.
 * - A file that failed nowhere is a flake (a quarantine candidate; the next verify decides).
 * - Each first-failing commit is a culprit group, newest first. A group is held for a person when its commit is a
 *   revert or changes `.github/` (spec §7.2's last row), or when the round skipped commits just before it, so the break
 *   lies somewhere in a range (D-9699: report-only, another round narrows it).
 * The kind: `pre-existing`, then `ambiguous`, then `culprit` (some group not held), `held` (every group held), and
 * `flake` when no file failed anywhere.
 *
 * @param {{ files: string[], parent: { failing: string[] } | null, answers: Answer[] }} args
 * @returns {Verdict}
 */
export function culpritVerdict({ files, parent, answers }) {
  const empty = { groups: [], flaky: [], preExisting: [], ambiguous: [] };
  if (parent === null) return { kind: 'pre-existing', ...empty, preExisting: [...files].sort(), reason: 'no verified parent exists' };
  const pre = files.filter((f) => parent.failing.includes(f)).sort();
  if (pre.length > 0) return { kind: 'pre-existing', ...empty, preExisting: pre, reason: `already failing at the batch's parent: ${pre.join(', ')}` };
  if (files.length > 0 && answers.length === 0) return { kind: 'ambiguous', ...empty, ambiguous: [...files].sort(), reason: 'the bisect gave no answers' };

  /** @type {Map<string, string[]>} */
  const byCulprit = new Map();
  const flaky = [];
  const ambiguous = [];
  for (const f of [...files].sort()) {
    const fails = answers.map((a) => a.failing.includes(f));
    const first = fails.indexOf(true);
    if (first < 0) { flaky.push(f); continue; }
    if (fails.slice(first).some((x) => !x)) { ambiguous.push(f); continue; }
    const c = answers[first].sha;
    byCulprit.set(c, [...(byCulprit.get(c) ?? []), f]);
  }
  if (ambiguous.length > 0) {
    return { kind: 'ambiguous', groups: [], flaky, preExisting: [], ambiguous, reason: `not monotone within the batch: ${ambiguous.join(', ')}` };
  }
  const order = new Map(answers.map((a, i) => [a.sha, i]));
  const groups = [...byCulprit.entries()]
    .sort(([a], [b]) => (order.get(b) ?? 0) - (order.get(a) ?? 0))
    .map(([sha, groupFiles]) => {
      const a = answers[order.get(sha) ?? 0];
      const held = a.isRevert ? 'a revert' : a.touchesCi ? 'changes .github/'
        : a.gapBefore > 0 ? `a range of ${a.gapBefore + 1} commits ending here; another round narrows it` : null;
      return { sha, files: groupFiles, held };
    });
  if (groups.length === 0) return { kind: 'flake', groups, flaky, preExisting: [], ambiguous: [], reason: 'no file failed twice at any commit, the head included' };
  const kind = groups.every((g) => g.held !== null) ? 'held' : 'culprit';
  return { kind, groups, flaky, preExisting: [], ambiguous: [], reason: `${groups.length} culprit group(s)${flaky.length ? `, ${flaky.length} flaky file(s)` : ''}` };
}

/**
 * Whether the revert job (PR 5) may revert `group`'s commit: refuses a held group, a commit that is not the group's,
 * a revert of a revert, a culprit that changes `.github/`, a commit that already has an open auto-revert, and more than
 * MAX_REVERTS a batch.
 *
 * @param {{ group: Group, commit: { sha: string, isRevert: boolean, touchesCi: boolean }, openAutoReverts: string[],
 *   revertsThisBatch: number }} args
 * @returns {{ ok: boolean, reason: string }}
 */
export function mayRevert({ group, commit, openAutoReverts, revertsThisBatch }) {
  if (group.held !== null) return { ok: false, reason: `held: ${group.held}` };
  if (commit.sha !== group.sha) return { ok: false, reason: 'the commit is not the group\'s culprit' };
  if (commit.isRevert) return { ok: false, reason: 'a revert is never reverted automatically' };
  if (commit.touchesCi) return { ok: false, reason: 'a change to .github/ is never reverted automatically' };
  if (openAutoReverts.includes(commit.sha)) return { ok: false, reason: 'an auto-revert for this commit is already open' };
  if (revertsThisBatch >= MAX_REVERTS) return { ok: false, reason: `at most ${MAX_REVERTS} reverts a batch` };
  return { ok: true, reason: 'a single culprit, not yet reverted' };
}

// ── the CLI ──────────────────────────────────────────────────────────────────

/** @param {Record<string, string>} kv */
function output(kv) {
  const text = Object.entries(kv).map(([k, v]) => `${k}=${v}\n`).join('');
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, text);
  else process.stdout.write(text);
}

/** @param {string} md */
function summary(md) {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  process.stdout.write(md);
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const SHA = /^[0-9a-f]{40}$/;

/** `verify-failed`: `failed=true` only when the run's VERIFY_JOB concluded `failure` (a cancelled or skipped verify is no
 *  evidence, spec §7.1); any read failure throws (exit 1, no answer). Env: REPO, RUN_ID. */
async function verifyFailed() {
  const repo = process.env.REPO ?? '';
  const runId = process.env.RUN_ID ?? '';
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^\d+$/.test(runId)) throw new Error('verify-failed: REPO and RUN_ID are required');
  const jobs = await apiList(`/repos/${repo}/actions/runs/${runId}/jobs?per_page=${PER_PAGE}`, 'jobs');
  const verify = jobs.find((j) => j && typeof j === 'object' && j.name === VERIFY_JOB);
  output({ failed: String(!!verify && verify.conclusion === 'failure') });
}

/** `batch`: the round's matrix, from git in the checkout. Env: BASE (the last verified head, or `none`), HEAD_SHA. Each
 *  row carries the commit's facts the decider reads (a `Revert "` subject; a change under `.github/`); the parent row
 *  is the batch's parent, measured too, so `decide` can tell a pre-existing failure. */
function batch() {
  const base = process.env.BASE ?? '';
  const head = process.env.HEAD_SHA ?? '';
  if (!SHA.test(head)) throw new Error('batch: HEAD_SHA must be a full sha');
  const lastVerified = SHA.test(base) ? base : null;
  const firstParents = lastVerified ? git('rev-list', '--first-parent', '--reverse', `${lastVerified}..${head}`).split('\n').filter(Boolean) : [];
  const { commits, gaps } = batchCommits({ lastVerified, head, firstParents });
  const rows = commits.map((sha, i) => ({
    sha, role: 'batch', gapBefore: gaps[i],
    isRevert: git('log', '-1', '--format=%s', sha).startsWith('Revert "'),
    touchesCi: git('diff-tree', '--no-commit-id', '--name-only', '-r', sha).split('\n').some((p) => p.startsWith('.github/')),
  }));
  const include = lastVerified && rows.length > 0 ? [{ sha: lastVerified, role: 'parent', gapBefore: 0, isRevert: false, touchesCi: false }, ...rows] : [];
  output({ count: String(rows.length), matrix: JSON.stringify({ include }) });
  summary(`**Culprit batch:** ${rows.length} commit(s) after ${lastVerified ?? 'no verified head'}${firstParents.length > rows.length ? ` (${firstParents.length} in all; this round samples ${rows.length})` : ''}\n`);
}

/** `decide`: the verdict from the downloaded answers. Env: REPORT (verify-report.json), MATRIX (batch's), ANSWERS_DIR,
 *  OUT. Writes the verdict JSON and the summary; exits 0 whatever the verdict (it reports, it does not gate). */
function decide() {
  const report = JSON.parse(readFileSync(process.env.REPORT ?? '', 'utf8'));
  const { include } = JSON.parse(process.env.MATRIX ?? '{"include":[]}');
  /** @type {Map<string, string[]>} */
  const failingAt = new Map();
  for (const name of readdirSync(process.env.ANSWERS_DIR ?? '', { recursive: true })) {
    if (!String(name).endsWith('.json')) continue;
    const a = JSON.parse(readFileSync(path.join(process.env.ANSWERS_DIR ?? '', String(name)), 'utf8'));
    if (a && SHA.test(a.sha) && Array.isArray(a.failing)) failingAt.set(a.sha, a.failing.filter((f) => typeof f === 'string'));
  }
  const parentRow = include.find((r) => r.role === 'parent');
  const parent = parentRow && failingAt.has(parentRow.sha) ? { failing: failingAt.get(parentRow.sha) ?? [] } : null;
  const answers = include.filter((r) => r.role === 'batch' && failingAt.has(r.sha))
    .map((r) => ({ sha: r.sha, failing: failingAt.get(r.sha) ?? [], isRevert: !!r.isRevert, touchesCi: !!r.touchesCi, gapBefore: Number(r.gapBefore) || 0 }));
  const files = Array.isArray(report.failedFiles) ? report.failedFiles : [];
  const verdict = culpritVerdict({ files, parent, answers });
  const out = process.env.OUT ?? '';
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify({ head: report.head, base: report.base, ...verdict }, null, 2)}\n`);
  const lines = [`**Culprit verdict:** \`${verdict.kind}\`: ${verdict.reason}\n`];
  for (const g of verdict.groups) lines.push(`- \`${g.sha}\`${g.held ? ` (held: ${g.held})` : ''}: ${g.files.map((f) => `\`${f}\``).join(', ')}\n`);
  for (const f of verdict.flaky) lines.push(`- flaky (a quarantine candidate): \`${f}\`\n`);
  lines.push('\nReport only: nothing is reverted (fast-merge plan PR 4).\n');
  summary(lines.join(''));
}

/** The files that failed BOTH times at one commit (spec §7.1: a file counts as failing there only then), from the two
 *  file-times reports of the bisect's two runs, named as the verify report names them (verdict.mjs `verifyReport`).
 *  @param {unknown} first @param {unknown} second @returns {string[]} */
export function failingBothTimes(first, second) {
  const red = (r) => verifyReport({ head: '', base: '', reports: [/** @type {any} */ (r ?? {})], retried: [] }).failedFiles;
  const again = new Set(red(second));
  return red(first).filter((f) => again.has(f));
}

/** `answer`: one bisected commit's answer. Env: SHA, FIRST and SECOND (the two runs' reports; a missing one reads as no
 *  file red), OUT. */
function answer() {
  const sha = process.env.SHA ?? '';
  if (!SHA.test(sha)) throw new Error('answer: SHA must be a full sha');
  const readOr = (p) => { try { return JSON.parse(readFileSync(p ?? '', 'utf8')); } catch { return {}; } };
  const failing = failingBothTimes(readOr(process.env.FIRST), readOr(process.env.SECOND));
  const out = process.env.OUT ?? '';
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify({ sha, failing }, null, 2)}\n`);
  summary(`**${sha.slice(0, 7)}:** ${failing.length ? failing.map((f) => `\`${f}\``).join(', ') + ' failed both times' : 'no file failed both times'}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const cmd = process.argv[2];
  const run = { 'verify-failed': verifyFailed, batch, answer, decide }[cmd ?? ''];
  if (!run) {
    process.stderr.write('usage: node culprit.mjs verify-failed|batch|answer|decide\n');
    process.exitCode = 2;
  } else {
    // verdict.mjs, imported for its report reader, sets a failing exit code at load (it fails closed); a command that
    // finishes sets 0, and one that throws sets 1.
    Promise.resolve().then(run).then(() => { process.exitCode = 0; }).catch((e) => {
      process.stderr.write(`culprit.mjs ${cmd}: ${e instanceof Error ? e.message : e}\n`);
      process.exitCode = 1;
    });
  }
}
