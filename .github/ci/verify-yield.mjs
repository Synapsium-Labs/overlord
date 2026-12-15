// The post-merge verify run yields to the merge queue while it is shadow-only (fast-merge plan 3.7, D-9736).
//
// A push to `main` starts a full-suite verify run on the same hosted runners the merge queue's group runs wait for, and
// with the queue busy those runs sat QUEUED, not started, for over ninety minutes (measured 2026-12-15). Nothing reads
// the verify verdict yet (plan 3.6), so while the queue has a run queued or in progress the verify run DEFERS: `select`
// answers `deferred`, every verify leg skips, `post-merge verify` does not run, and a job of its own records why. A
// deferred run is no evidence either way: `main-artifact.mjs` finds no green VERIFY_JOB on it, so `verified` and
// `last-verified` read it as no verdict, and the culprit finder, which acts only on a red run whose verify job failed,
// never starts on it.
//
// The catch-up (`verify-catchup.yml`, a short cron) re-runs main's newest push run when that run was deferred and the
// queue is idle. A re-run keeps the run's event (`push`) and head, so it is the same trusted evidence a first attempt
// would have been. Its `select` asks the queue again, so a queue that is busy once more defers it again, up to
// CATCHUP_MAX_ATTEMPTS attempts.
//
// Two subcommands, each one read (and the catch-up's one re-run), with the job's own token:
//   queue   --repo OWNER/NAME                  -> `queue=busy|idle|unmeasured`
//   catchup --repo OWNER/NAME --repo-id ID     -> one summary line; re-runs at most one run
// Every doubt answers the side that changes nothing: an unmeasured queue runs the verify (the status quo), and the
// catch-up re-runs nothing.

import { pathToFileURL } from 'node:url';
import { VERIFY_JOB, isTrustedVerifyRun } from './main-artifact.mjs';

/** The job a deferred verify run carries instead of VERIFY_JOB; ci-verify-yield.test.ts holds ci.yml's `name:` equal. */
export const DEFERRED_JOB = 'post-merge verify deferred';

/** A workflow run in these states holds, or waits for, a runner. */
export const BUSY_STATUSES = Object.freeze(['queued', 'in_progress', 'waiting', 'pending', 'requested']);

/** A deferred run is re-run at most until its attempt reaches this many; then it waits for the next push. */
export const CATCHUP_MAX_ATTEMPTS = 6;

/** Whether the merge queue is busy: any `merge_group` run of ci.yml in `runs` that is queued, waiting or in progress.
 *  @param {unknown} runs @returns {'busy' | 'idle' | 'unmeasured'} */
export function queueState(runs) {
  if (!Array.isArray(runs)) return 'unmeasured';
  for (const r of runs) {
    if (!r || typeof r !== 'object') return 'unmeasured';
    const run = /** @type {{ event?: unknown, status?: unknown }} */ (r);
    if (run.event === 'merge_group' && typeof run.status === 'string' && BUSY_STATUSES.includes(run.status)) return 'busy';
  }
  return 'idle';
}

/**
 * What the catch-up does with main's newest push run of ci.yml.
 * @param {{ queue: 'busy' | 'idle' | 'unmeasured', run: any, jobs: Array<{ name?: string, conclusion?: string | null }> | null,
 *   repoId: number }} args
 * @returns {{ act: 'rerun', runId: number, why: string } | { act: 'none', why: string }}
 */
export function catchupDecision({ queue, run, jobs, repoId }) {
  if (queue !== 'idle') return { act: 'none', why: `the merge queue is ${queue}` };
  if (!run) return { act: 'none', why: 'no push run of ci.yml on main' };
  if (!isTrustedVerifyRun(run, repoId)) return { act: 'none', why: `run ${run.id} is no trusted verify run` };
  if (run.status !== 'completed') return { act: 'none', why: `run ${run.id} is ${run.status}` };
  if (!Array.isArray(jobs)) return { act: 'none', why: `run ${run.id}'s jobs were not read` };
  const verify = jobs.find((j) => j?.name === VERIFY_JOB);
  const deferred = jobs.find((j) => j?.name === DEFERRED_JOB);
  if (verify && verify.conclusion !== 'skipped') return { act: 'none', why: `run ${run.id} verified (${verify.conclusion})` };
  if (!deferred || deferred.conclusion !== 'success') return { act: 'none', why: `run ${run.id} was not deferred` };
  const attempt = Number.isInteger(run.run_attempt) ? run.run_attempt : 1;
  if (attempt >= CATCHUP_MAX_ATTEMPTS) return { act: 'none', why: `run ${run.id} reached ${attempt} attempts; the next push verifies` };
  return { act: 'rerun', runId: run.id, why: `run ${run.id} (${String(run.head_sha).slice(0, 12)}) was deferred and the queue is idle` };
}

async function api(method, route) {
  const base = process.env.GITHUB_API_URL || 'https://api.github.com';
  const res = await fetch(`${base}${route}`, {
    method,
    headers: {
      authorization: `Bearer ${process.env.GITHUB_TOKEN ?? ''}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
    },
  });
  if (!res.ok) throw new Error(`${method} ${route}: HTTP ${res.status}`);
  return res.status === 204 || res.status === 201 ? null : res.json();
}

function argsOf(argv) {
  /** @type {Record<string, string>} */
  const out = {};
  for (let i = 0; i < argv.length; i += 2) if (argv[i]?.startsWith('--')) out[argv[i].slice(2)] = argv[i + 1] ?? '';
  return out;
}

/** @param {string} repo @returns {Promise<'busy' | 'idle' | 'unmeasured'>} */
async function readQueue(repo) {
  try {
    const body = await api('GET', `/repos/${repo}/actions/workflows/ci.yml/runs?event=merge_group&per_page=30`);
    return queueState(body && typeof body === 'object' ? body.workflow_runs : undefined);
  } catch (e) {
    process.stderr.write(`verify-yield: the queue could not be read (${e instanceof Error ? e.message : e})\n`);
    return 'unmeasured';
  }
}

async function queueCli(argv) {
  const { repo } = argsOf(argv);
  if (!repo) throw new Error('usage: verify-yield.mjs queue --repo OWNER/NAME');
  process.stdout.write(`queue=${await readQueue(repo)}\n`);
}

async function catchupCli(argv) {
  const { repo, 'repo-id': rid } = argsOf(argv);
  const repoId = Number(rid);
  if (!repo || !Number.isInteger(repoId)) throw new Error('usage: verify-yield.mjs catchup --repo OWNER/NAME --repo-id ID');
  const queue = await readQueue(repo);
  let run = null;
  let jobs = null;
  if (queue === 'idle') {
    const body = await api('GET', `/repos/${repo}/actions/workflows/ci.yml/runs?branch=main&event=push&per_page=5`);
    const runs = body && typeof body === 'object' && Array.isArray(body.workflow_runs) ? body.workflow_runs : [];
    run = runs[0] ?? null;
    if (run && Number.isInteger(run.id)) {
      const jb = await api('GET', `/repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`);
      jobs = jb && typeof jb === 'object' && Array.isArray(jb.jobs) ? jb.jobs : null;
    }
  }
  const d = catchupDecision({ queue, run, jobs, repoId });
  if (d.act === 'rerun') await api('POST', `/repos/${repo}/actions/runs/${d.runId}/rerun`);
  process.stdout.write(`verify-catchup: ${d.act === 'rerun' ? 're-ran' : 'nothing'}: ${d.why}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const subs = { queue: queueCli, catchup: catchupCli };
  const sub = process.argv[2];
  if (!(sub in subs)) {
    process.stderr.write('usage: verify-yield.mjs queue|catchup ...\n');
    process.exitCode = 2;
  } else {
    subs[/** @type {'queue' | 'catchup'} */ (sub)](process.argv.slice(3)).catch((e) => {
      process.stderr.write(`verify-yield.mjs ${sub}: ${e instanceof Error ? e.message : e}\n`);
      // The queue answer is never an error (readQueue folds it to unmeasured); a catch-up that failed re-ran nothing.
      process.exitCode = 1;
    });
  }
}
