// The spot runners' pre-job policy (fast-merge spec §15.1 and §15.4, revised for AWS spot runners, D-9683).
//
// This repository is public, and GitHub's labels route jobs without granting anything: a pull request can name the
// spot runners' label in its own workflow. So every spot runner runs `deploy/ci-runners/ami/job-policy.mjs hook` before
// the first step of its one job (ACTIONS_RUNNER_HOOK_JOB_STARTED, baked into the image), and a non-zero exit fails the
// job before any of its code runs. This suite pins the rule, row by row: each admitted row once, each refused shape
// once, and the hook's CLI on fixture environments. Red-first: every case was red with the module absent, and each
// refusal case goes red when its clause in `mayRun` is deleted (measured when this file landed).
import { describe, it, expect, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSyncGroup } from './spawnGroup.js';
import { mayRun, decideHook, prNumberOfQueueRef, groupMembers, GROUP_MEMBERS_MAX } from '../../deploy/ci-runners/ami/job-policy.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const POLICY = path.join(REPO, 'deploy', 'ci-runners', 'ami', 'job-policy.mjs');

const R = 'owner-a/repo-a';
const QUEUE_REF = 'refs/heads/gh-readonly-queue/main/pr-41-0123456789abcdef0123456789abcdef01234567';
// A queue of two: #40's group commit A sits on main, #41's group commit B on A, so #41's group holds both.
const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);
const REF_40 = 'refs/heads/gh-readonly-queue/main/pr-40-' + 'c'.repeat(40);
const REFS = [{ ref: REF_40, sha: SHA_A }, { ref: QUEUE_REF, sha: SHA_B }];
const wf = (file: string, ref: string, repo = R): string => `${repo}/.github/workflows/${file}@${ref}`;

const base = { repository: R, expectedRepository: R };

describe('mayRun admits exactly the trusted rows', () => {
  it.each([
    ['merge_group', QUEUE_REF, 'ci.yml', { groupFromFork: false }],
    ['push', 'refs/heads/main', 'ci.yml', {}],
    ['schedule', 'refs/heads/main', 'ci.yml', {}],
    ['workflow_dispatch', 'refs/heads/main', 'ci.yml', {}],
    ['workflow_dispatch', 'refs/heads/main', 'ci-pool-canary.yml', {}],
    ['workflow_run', 'refs/heads/main', 'culprit.yml', {}],
  ])('%s on %s from %s', (event, ref, file, extra) => {
    expect(mayRun({ ...base, event, ref, workflowRef: wf(file, ref), ...extra })).toEqual({ ok: true, why: expect.any(String) });
  });
});

describe('mayRun refuses everything else', () => {
  const refused = (input: Parameters<typeof mayRun>[0]): string => {
    const v = mayRun(input);
    expect(v.ok).toBe(false);
    return v.why;
  };

  it('a pull request, whatever its ref', () => {
    expect(refused({ ...base, event: 'pull_request', ref: 'refs/pull/7/merge', workflowRef: wf('ci.yml', 'refs/pull/7/merge') }))
      .toMatch(/event pull_request/);
  });
  it('pull_request_target, even on main', () => {
    expect(refused({ ...base, event: 'pull_request_target', ref: 'refs/heads/main', workflowRef: wf('ci.yml', 'refs/heads/main') }))
      .toMatch(/event pull_request_target/);
  });
  it('a push to another branch', () => {
    expect(refused({ ...base, event: 'push', ref: 'refs/heads/feature', workflowRef: wf('ci.yml', 'refs/heads/feature') }))
      .toMatch(/ref refs\/heads\/feature/);
  });
  it('a dispatch on a feature ref', () => {
    expect(refused({ ...base, event: 'workflow_dispatch', ref: 'refs/heads/x', workflowRef: wf('ci.yml', 'refs/heads/x') }))
      .toMatch(/ref/);
  });
  it('a workflow file not on the list', () => {
    expect(refused({ ...base, event: 'push', ref: 'refs/heads/main', workflowRef: wf('evil.yml', 'refs/heads/main') }))
      .toMatch(/workflow evil\.yml/);
  });
  it('a workflow ref whose @ref is not the run ref', () => {
    expect(refused({ ...base, event: 'push', ref: 'refs/heads/main', workflowRef: wf('ci.yml', 'refs/heads/other') }))
      .toMatch(/workflow ref/);
  });
  it('another repository', () => {
    expect(refused({ ...base, repository: 'owner-b/repo-b', event: 'push', ref: 'refs/heads/main', workflowRef: wf('ci.yml', 'refs/heads/main', 'owner-b/repo-b') }))
      .toMatch(/repository/);
  });
  it('a workflow defined in another repository (a reusable workflow called from elsewhere)', () => {
    expect(refused({ ...base, event: 'push', ref: 'refs/heads/main', workflowRef: wf('ci.yml', 'refs/heads/main', 'owner-b/repo-b') }))
      .toMatch(/workflow ref/);
  });
  it('no expected repository baked into the image', () => {
    expect(refused({ repository: R, expectedRepository: '', event: 'push', ref: 'refs/heads/main', workflowRef: wf('ci.yml', 'refs/heads/main') }))
      .toMatch(/expected repository/);
  });
  it('a merge group holding a pull request from a fork', () => {
    expect(refused({ ...base, event: 'merge_group', ref: QUEUE_REF, workflowRef: wf('ci.yml', QUEUE_REF), groupFromFork: true }))
      .toMatch(/fork/);
  });
  it('a merge group whose pull requests could not be measured', () => {
    expect(refused({ ...base, event: 'merge_group', ref: QUEUE_REF, workflowRef: wf('ci.yml', QUEUE_REF), groupFromFork: null }))
      .toMatch(/unmeasured/);
  });
  it('a merge group of another base branch', () => {
    const ref = 'refs/heads/gh-readonly-queue/release/pr-1-ab';
    expect(refused({ ...base, event: 'merge_group', ref, workflowRef: wf('ci.yml', ref), groupFromFork: false })).toMatch(/ref/);
  });
  it('workflow_run of a file other than culprit.yml', () => {
    expect(refused({ ...base, event: 'workflow_run', ref: 'refs/heads/main', workflowRef: wf('ci.yml', 'refs/heads/main') }))
      .toMatch(/workflow ci\.yml/);
  });
  it('an unset event', () => {
    expect(refused({ ...base, event: '', ref: 'refs/heads/main', workflowRef: wf('ci.yml', 'refs/heads/main') })).toMatch(/event/);
  });
});

describe('the queue ref names its pull request', () => {
  it('reads the number', () => expect(prNumberOfQueueRef(QUEUE_REF)).toBe(41));
  it('answers null for anything else', () => {
    expect(prNumberOfQueueRef('refs/heads/main')).toBeNull();
    expect(prNumberOfQueueRef('refs/heads/gh-readonly-queue/main/prx-1-ab')).toBeNull();
  });
});

describe('groupMembers measures every pull request a merge group holds (D-9741)', () => {
  it('a group of one', () => expect(groupMembers([SHA_B], [{ ref: QUEUE_REF, sha: SHA_B }], SHA_B, 41)).toEqual({ prs: [41] }));
  it('a group that carries the entry ahead of it', () => expect(groupMembers([SHA_A, SHA_B], REFS, SHA_B, 41)).toEqual({ prs: [40, 41] }));
  it('a commit no queue ref points at is unmeasured', () => {
    expect(groupMembers([SHA_A, SHA_B], [{ ref: QUEUE_REF, sha: SHA_B }], SHA_B, 41)).toEqual({ unmeasured: expect.stringMatching(/0 queue refs/) });
  });
  it('a commit two queue refs point at is unmeasured', () => {
    const two = [...REFS, { ref: 'refs/heads/gh-readonly-queue/main/pr-39-' + 'd'.repeat(40), sha: SHA_A }];
    expect(groupMembers([SHA_A, SHA_B], two, SHA_B, 41)).toEqual({ unmeasured: expect.stringMatching(/2 queue refs/) });
  });
  it('a group head that maps to another pull request is unmeasured', () => {
    expect(groupMembers([SHA_B], [{ ref: REF_40, sha: SHA_B }], SHA_B, 41)).toEqual({ unmeasured: expect.stringMatching(/#40, not #41/) });
  });
  it('a head that is not among the commits, and no commits at all, are unmeasured', () => {
    expect(groupMembers([SHA_A], REFS, SHA_B, 41)).toEqual({ unmeasured: expect.stringMatching(/head/) });
    expect(groupMembers([], REFS, SHA_B, 41)).toEqual({ unmeasured: expect.stringMatching(/no commit/) });
  });
  it('a queue ref of another base branch maps nothing', () => {
    const other = [{ ref: 'refs/heads/gh-readonly-queue/release/pr-40-' + 'c'.repeat(40), sha: SHA_A }, { ref: QUEUE_REF, sha: SHA_B }];
    expect(groupMembers([SHA_A, SHA_B], other, SHA_B, 41)).toEqual({ unmeasured: expect.stringMatching(/0 queue refs/) });
  });
  it('more members than GROUP_MEMBERS_MAX is unmeasured', () => {
    const n = GROUP_MEMBERS_MAX + 1;
    const shas = Array.from({ length: n }, (_, i) => i.toString(16).padStart(40, '0'));
    const refs = shas.map((sha, i) => ({ ref: `refs/heads/gh-readonly-queue/main/pr-${i === n - 1 ? 41 : 100 + i}-${'e'.repeat(40)}`, sha }));
    expect(groupMembers(shas, refs, shas[n - 1]!, 41)).toEqual({ unmeasured: expect.stringMatching(/pull requests in one group/) });
  });
});

describe('decideHook measures the fork question for every member and fails closed', () => {
  const env = (event: string, ref: string, file = 'ci.yml', sha = SHA_B): Record<string, string> => ({
    GITHUB_EVENT_NAME: event, GITHUB_REF: ref, GITHUB_WORKFLOW_REF: wf(file, ref), GITHUB_REPOSITORY: R, GITHUB_SHA: sha,
  });
  const reader = (heads: Record<number, string>, commits = [SHA_A, SHA_B], refs = REFS) => {
    const pr = async (n: number) => { if (!(n in heads)) throw new Error(`#${n} not found`); return { headRepository: heads[n]! }; };
    // Callable as well: the reader the hook took before D-9741 was `readPr(n)` alone, asked for the ref's pull request only.
    return Object.assign(pr, { pr, groupCommits: async () => commits, queueRefs: async () => refs });
  };

  it('admits a group whose every pull request comes from this repository', async () => {
    expect((await decideHook(env('merge_group', QUEUE_REF), R, reader({ 40: R, 41: R }))).ok).toBe(true);
  });
  it('refuses a group whose own pull request comes from a fork', async () => {
    expect(await decideHook(env('merge_group', QUEUE_REF), R, reader({ 40: R, 41: 'someone/fork' })))
      .toEqual({ ok: false, why: expect.stringMatching(/fork/) });
  });
  it('refuses a group that carries a fork pull request queued ahead of its own', async () => {
    expect(await decideHook(env('merge_group', QUEUE_REF), R, reader({ 40: 'someone/fork', 41: R })))
      .toEqual({ ok: false, why: expect.stringMatching(/fork/) });
  });
  it('refuses when the group cannot be read', async () => {
    const r = Object.assign(reader({ 40: R, 41: R }), { groupCommits: async () => { throw new Error('network'); } });
    expect(await decideHook(env('merge_group', QUEUE_REF), R, r)).toEqual({ ok: false, why: expect.stringMatching(/unmeasured.*could not be read/) });
  });
  it('refuses when a member cannot be read', async () => {
    expect(await decideHook(env('merge_group', QUEUE_REF), R, reader({ 41: R })))
      .toEqual({ ok: false, why: expect.stringMatching(/unmeasured.*#40/) });
  });
  it('refuses a member that names no head repository', async () => {
    expect(await decideHook(env('merge_group', QUEUE_REF), R, reader({ 40: '', 41: R })))
      .toEqual({ ok: false, why: expect.stringMatching(/unmeasured.*#40 names no head repository/) });
  });
  it('refuses when the runner names no group head commit', async () => {
    expect(await decideHook(env('merge_group', QUEUE_REF, 'ci.yml', ''), R, reader({ 40: R, 41: R })))
      .toEqual({ ok: false, why: expect.stringMatching(/unmeasured.*head commit/) });
  });
  it('asks nothing for a push to main', async () => {
    const never = { pr: async () => { throw new Error('must not be asked'); }, groupCommits: async () => { throw new Error('must not be asked'); },
      queueRefs: async () => { throw new Error('must not be asked'); } };
    expect((await decideHook(env('push', 'refs/heads/main'), R, never)).ok).toBe(true);
  });
});

describe('the hook CLI', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ci-runners-hook-'));
  const expectedFile = path.join(dir, 'expected-repository');
  writeFileSync(expectedFile, `${R}\n`);
  const run = (env: Record<string, string>): number => spawnSync(process.execPath, [POLICY, 'hook'], {
    env: { PATH: process.env.PATH ?? '', CCRC_POLICY_EXPECTED_FILE: expectedFile, ...env }, encoding: 'utf8',
  }).status ?? -1;

  it('exits 0 for a push to main', () => {
    expect(run({ GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main', GITHUB_WORKFLOW_REF: wf('ci.yml', 'refs/heads/main'), GITHUB_REPOSITORY: R })).toBe(0);
  });
  it('exits 1 for a pull request', () => {
    expect(run({ GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF: 'refs/pull/7/merge', GITHUB_WORKFLOW_REF: wf('ci.yml', 'refs/pull/7/merge'), GITHUB_REPOSITORY: R })).toBe(1);
  });
  it('exits 1 when GITHUB_EVENT_NAME is unset', () => {
    expect(run({ GITHUB_REF: 'refs/heads/main', GITHUB_WORKFLOW_REF: wf('ci.yml', 'refs/heads/main'), GITHUB_REPOSITORY: R })).toBe(1);
  });
  it('exits 1 when the expected repository file is missing', () => {
    expect(spawnSync(process.execPath, [POLICY, 'hook'], {
      env: { PATH: process.env.PATH ?? '', CCRC_POLICY_EXPECTED_FILE: path.join(dir, 'absent'),
        GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main', GITHUB_WORKFLOW_REF: wf('ci.yml', 'refs/heads/main'), GITHUB_REPOSITORY: R },
    }).status).toBe(1);
  });
  it('exits 2 for an unknown arm', () => {
    expect(spawnSync(process.execPath, [POLICY, 'nope']).status).toBe(2);
  });
});

// The runner starts job-started.sh as `bash -e <file>` from its worker process. A refusal must kill that parent: a
// failed hook alone still lets steps with `if: always()` run.
describe('the script the runner starts', () => {
  const HOOK = path.join(REPO, 'deploy', 'ci-runners', 'ami', 'job-started.sh');
  const NODE_PATH = '/opt/ccrc-ci/node/bin/node';
  const POLICY_PATH = '/opt/ccrc-ci/job-policy.mjs';
  const WAIT = '/usr/bin/sleep 5';
  const dir = mkdtempSync(path.join(tmpdir(), 'ci-runners-job-started-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const file = (name: string, text: string): string => {
    const to = path.join(dir, name);
    writeFileSync(to, text);
    return to;
  };
  /** `text` with `from`, found exactly once, replaced. */
  const swap = (text: string, from: string, to: string): string => {
    expect(text.split(from), from).toHaveLength(2);
    return text.replace(from, () => to); // a function: `$$` in a plain replacement string means `$`
  };
  /** The real policy, reading the expected repository from a fixture instead of the image's file. */
  const realPolicy = (): string => file('job-policy.mjs',
    swap(readFileSync(POLICY, 'utf8'), '/opt/ccrc-ci/expected-repository', file('expected-repository', `${R}\n`)));

  type Over = { node?: string; policy?: string; wait?: string };

  /** Runs a copy of the script, its image paths pointed elsewhere and with no wait, under a throwaway parent bash that
   *  stands for the runner's worker: never from this process, which a refusal would kill. The parent records the
   *  hook's exit code; `marker` is null when it did not live to do so. */
  const run = (env: Record<string, string>, { node = process.execPath, policy, wait = '/usr/bin/sleep 0' }: Over = {}) => {
    let text = readFileSync(HOOK, 'utf8');
    text = swap(text, NODE_PATH, `'${node}'`);
    text = swap(text, POLICY_PATH, `'${policy ?? realPolicy()}'`);
    const hook = file('job-started.sh', swap(text, WAIT, wait));
    const marker = path.join(dir, 'marker');
    rmSync(marker, { force: true });
    const r = spawnSyncGroup('bash', ['-c', 'bash -e "$1"; echo "$?" > "$2"', 'worker', hook, marker], {
      env: { PATH: process.env.PATH ?? '', ...env }, encoding: 'utf8', timeout: 20_000,
    });
    return { signal: r.signal, stdout: r.stdout, marker: existsSync(marker) ? readFileSync(marker, 'utf8').trim() : null };
  };

  const vars = (event: string, ref: string): Record<string, string> =>
    ({ GITHUB_EVENT_NAME: event, GITHUB_REF: ref, GITHUB_WORKFLOW_REF: wf('ci.yml', ref), GITHUB_REPOSITORY: R });
  const admitted = vars('push', 'refs/heads/main');
  const stopped = { signal: 'SIGKILL', marker: null };

  it('lets an admitted job go on', () => {
    const r = run(admitted);
    expect(r).toMatchObject({ signal: null, marker: '0' });
    expect(r.stdout).toMatch(/^ci-runners job policy: admitted: [^\n]*\n$/);
  });

  it('kills its parent on a refusal, after the policy\'s one line', () => {
    const r = run(vars('pull_request', 'refs/pull/7/merge'));
    expect(r).toMatchObject(stopped);
    expect(r.stdout).toBe('ci-runners job policy: refused: event pull_request\n');
  });

  const says = (code: string): Over => ({ policy: file('stand-in.mjs', code) });
  it.each([
    ['Node is missing', (): Over => ({ node: '/nonexistent/node' })],
    ['the policy file is missing', (): Over => ({ policy: '/nonexistent/job-policy.mjs' })],
    ['the policy throws', () => says('throw new Error("boom");')],
    ['the policy is killed by a signal', () => says('process.kill(process.pid, "SIGKILL");')],
    ['the policy file is empty, which exits 0', () => says('')],
    ['the policy exits 0 with another line', () => says('console.log("ready");')],
    ['the admitted line is not first', () => says('console.log("x\\nci-runners job policy: admitted: y");')],
    ['the policy exits 1 with an admitted line', () => says('console.log("ci-runners job policy: admitted: y"); process.exitCode = 1;')],
  ])('kills its parent and prints a refusal when %s', (_name, over) => {
    const r = run(admitted, over());
    expect(r).toMatchObject(stopped);
    expect(r.stdout).toMatch(/^ci-runners job policy: refused: [^\n]*$/m);
  });

  it.each([
    ['a command of the refusal fails', 'false'],
    ['the script is signalled while it waits', 'kill -HUP $$; kill -INT $$; kill -TERM $$'],
  ])('still kills its parent when %s', (_name, wait) => {
    expect(run(vars('pull_request', 'refs/pull/7/merge'), { wait })).toMatchObject(stopped);
  });
});
