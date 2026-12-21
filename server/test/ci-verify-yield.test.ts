// The post-merge verify run yields to the merge queue while it is shadow-only (fast-merge plan 3.7, D-9736):
// verify-yield.mjs's two deciders, the catch-up workflow's shape, and main-artifact.mjs reading a deferred run as no
// verdict.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUSY_STATUSES, CATCHUP_MAX_ATTEMPTS, DEFERRED_JOB, catchupDecision, queueState,
} from '../../.github/ci/verify-yield.mjs';
import { VERIFY_JOB, lastVerified } from '../../.github/ci/main-artifact.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPO_ID = 42;

/** A trusted push run of ci.yml on main (main-artifact.mjs `isTrustedVerifyRun`). */
function pushRun(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 7, path: '.github/workflows/ci.yml', event: 'push', head_branch: 'main', head_sha: 'a'.repeat(40),
    status: 'completed', conclusion: 'success', run_attempt: 1,
    repository: { id: REPO_ID }, head_repository: { id: REPO_ID }, ...over,
  };
}
const deferredJobs = [{ name: DEFERRED_JOB, conclusion: 'success' }, { name: VERIFY_JOB, conclusion: 'skipped' }];

describe('verify-yield.mjs queueState: is a merge-queue run holding or waiting for a runner?', () => {
  it('busy for a merge_group run in any waiting or running state', () => {
    for (const status of BUSY_STATUSES) expect(queueState([{ event: 'merge_group', status }]), status).toBe('busy');
  });

  it('idle for no runs, finished queue runs, or busy runs of other events', () => {
    expect(queueState([])).toBe('idle');
    expect(queueState([{ event: 'merge_group', status: 'completed' }])).toBe('idle');
    expect(queueState([{ event: 'push', status: 'in_progress' }, { event: 'pull_request', status: 'queued' }])).toBe('idle');
  });

  it('unmeasured, never idle, for a listing it cannot read', () => {
    expect(queueState(undefined)).toBe('unmeasured');
    expect(queueState({ workflow_runs: [] })).toBe('unmeasured');
    expect(queueState([null])).toBe('unmeasured');
  });
});

describe('verify-yield.mjs catchupDecision: re-run main\'s newest push run only when it was deferred and the queue is idle', () => {
  it('re-runs a deferred run when the queue is idle', () => {
    expect(catchupDecision({ queue: 'idle', run: pushRun(), jobs: deferredJobs, repoId: REPO_ID })).toMatchObject({ act: 'rerun', runId: 7 });
    // A deferred run whose verify job is absent from the listing (it never started) is deferred too.
    expect(catchupDecision({ queue: 'idle', run: pushRun(), jobs: [deferredJobs[0]!], repoId: REPO_ID }).act).toBe('rerun');
  });

  it('does nothing while the queue is busy or unmeasured', () => {
    for (const queue of ['busy', 'unmeasured'] as const) {
      expect(catchupDecision({ queue, run: pushRun(), jobs: deferredJobs, repoId: REPO_ID }).act, queue).toBe('none');
    }
  });

  it('does nothing for a run that was verified, red, still running, untrusted, unread or at its attempt cap', () => {
    const none = (args: Parameters<typeof catchupDecision>[0]): string => catchupDecision(args).act;
    expect(none({ queue: 'idle', run: null, jobs: null, repoId: REPO_ID })).toBe('none');
    expect(none({ queue: 'idle', run: pushRun(), jobs: [{ name: VERIFY_JOB, conclusion: 'success' }], repoId: REPO_ID })).toBe('none');
    // A red verify is the culprit finder's, never re-run here.
    expect(none({ queue: 'idle', run: pushRun(), jobs: [{ name: VERIFY_JOB, conclusion: 'failure' }], repoId: REPO_ID })).toBe('none');
    expect(none({ queue: 'idle', run: pushRun({ status: 'in_progress' }), jobs: deferredJobs, repoId: REPO_ID })).toBe('none');
    expect(none({ queue: 'idle', run: pushRun({ event: 'pull_request' }), jobs: deferredJobs, repoId: REPO_ID })).toBe('none');
    expect(none({ queue: 'idle', run: pushRun({ head_repository: { id: 9 } }), jobs: deferredJobs, repoId: REPO_ID })).toBe('none');
    expect(none({ queue: 'idle', run: pushRun(), jobs: null, repoId: REPO_ID })).toBe('none');
    expect(none({ queue: 'idle', run: pushRun({ run_attempt: CATCHUP_MAX_ATTEMPTS }), jobs: deferredJobs, repoId: REPO_ID })).toBe('none');
    expect(none({ queue: 'idle', run: pushRun({ run_attempt: CATCHUP_MAX_ATTEMPTS - 1 }), jobs: deferredJobs, repoId: REPO_ID })).toBe('rerun');
    // A run with neither job (not a verify run of this shape) is not deferred.
    expect(none({ queue: 'idle', run: pushRun(), jobs: [{ name: 'select tests', conclusion: 'success' }], repoId: REPO_ID })).toBe('none');
  });
});

describe('main-artifact.mjs reads a deferred run as no verdict (D-9736)', () => {
  it('last-verified passes over a deferred run to the newest green one behind it', () => {
    const older = 'b'.repeat(40);
    const runs = [pushRun({ id: 9 }), pushRun({ id: 8, head_sha: older })];
    const jobsByRun = { 9: deferredJobs, 8: [{ name: VERIFY_JOB, conclusion: 'success' }] };
    // @ts-expect-error -- the fixture runs carry only the fields the deciders read
    expect(lastVerified({ runs, jobsByRun, isAncestor: () => true, head: 'a'.repeat(40), repoId: REPO_ID })).toBe(older);
    // @ts-expect-error -- as above
    expect(lastVerified({ runs: [runs[0]], jobsByRun, isAncestor: () => true, head: 'a'.repeat(40), repoId: REPO_ID })).toBeNull();
  });
});

describe('verify-catchup.yml: a short cron, main\'s own definition, one write permission on one job', () => {
  const src = readFileSync(path.join(ROOT, '.github/workflows/verify-catchup.yml'), 'utf8');

  it('runs on a schedule and by hand, never on a pull request or a push', () => {
    expect(src).toMatch(/^on:\n {2}schedule:\n {4}- cron: '[^']+'\n {2}workflow_dispatch:\n\n/m);
    expect(src).not.toMatch(/^\s{2}(pull_request|pull_request_target|push|workflow_run):/m);
  });

  it('grants nothing at the top, and the one job only contents read and actions write', () => {
    expect(src).toMatch(/^permissions: \{\}$/m);
    expect(src).toContain('    permissions:\n      contents: read\n      actions: write\n    steps:\n');
    expect(src.match(/^\s*permissions:/gm)).toHaveLength(2);
    expect(src).toContain('persist-credentials: false');
  });

  it('runs verify-yield.mjs catchup with the job\'s own token, its failure kept by pipefail, never cancelled mid-run', () => {
    expect(src).toContain('node .github/ci/verify-yield.mjs catchup --repo "$REPO" --repo-id "$REPO_ID" | tee -a "$GITHUB_STEP_SUMMARY"');
    expect(src).toContain('set -o pipefail');
    expect(src).toContain('GITHUB_TOKEN: ${{ github.token }}');
    expect(src).toMatch(/^concurrency:\n {2}group: verify-catchup\n {2}cancel-in-progress: false$/m);
  });
});
