// Which jobs may run on a spot runner (fast-merge spec §15.1, revised for AWS spot runners, D-9683).
//
// This repository is public, and a label routes a job without granting anything: a pull request can name the spot
// runners' label in its own copy of a workflow. So each spot runner runs this module's `hook` arm before the first
// step of its one job (`ACTIONS_RUNNER_HOOK_JOB_STARTED`, baked into the image by provision.sh), and job-started.sh
// stops a refused job, by killing the runner's worker, before any of its code runs. The runner, and the instance under
// it, are then thrown away.
//
// The image bakes this file from a commit of `main`, never from the job's checkout, and the hook reads only what a
// workflow cannot set: the runner's default `GITHUB_*` variables and the repository name baked into the image. A merge
// group is judged on EVERY pull request it holds, not only the one its ref names (D-9741): a group's commit is built on
// the groups ahead of it in the queue, so it carries their pull requests too. The members are measured from GitHub's own
// records, never from text a pull request controls: the commits between `main` and the group's head (the compare API),
// each mapped to a pull request by the read-only queue ref GitHub keeps pointing at that commit
// (`gh-readonly-queue/main/pr-<n>-<sha>`, which no push can create). Each member's head repository is then read from the
// public API. No token is used: each instance has its own public address (network.tf) and makes a few calls. Anything
// that cannot be measured whole refuses, so the hook fails closed.
//
// Pure decisions are `mayRun`, `prNumberOfQueueRef` and `groupMembers`; `decideHook` gathers the inputs through an
// injected reader; the CLI at the bottom is the only part that touches the environment, a file and the network.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const MAIN = 'refs/heads/main';
const QUEUE = /^refs\/heads\/gh-readonly-queue\/main\/pr-(\d+)-[0-9a-f]+$/;
const SHA = /^[0-9a-f]{40}$/;
/** More members than this is no group the queue builds (it builds at most a handful): refuse rather than call on. */
export const GROUP_MEMBERS_MAX = 20;

/** The rows that may reach a spot runner: event, ref test, workflow files. Everything else is refused. */
export const ROWS = [
  { event: 'merge_group', ref: (r) => QUEUE.test(r), workflows: ['ci.yml'] },
  { event: 'push', ref: (r) => r === MAIN, workflows: ['ci.yml'] },
  { event: 'schedule', ref: (r) => r === MAIN, workflows: ['ci.yml', 'ci-pool-canary.yml'] },
  { event: 'workflow_dispatch', ref: (r) => r === MAIN, workflows: ['ci.yml', 'ci-pool-canary.yml'] },
  // D-9582: the culprit's bisect is a workflow_run job of culprit.yml, which runs main's own definition.
  { event: 'workflow_run', ref: (r) => r === MAIN, workflows: ['culprit.yml'] },
];

/**
 * @typedef {{ event: string, ref: string, workflowRef: string, repository: string, expectedRepository: string,
 *   groupFromFork?: boolean | null, groupWhy?: string }} JobFacts
 * @typedef {{ ref: string, sha: string }} QueueRef
 * @typedef {{ ok: boolean, why: string }} Verdict
 */

/** The pull request number a merge-queue ref names, or null.
 *  @param {string | undefined} ref
 *  @returns {number | null} */
export function prNumberOfQueueRef(ref) {
  const m = QUEUE.exec(ref ?? '');
  return m ? Number(m[1]) : null;
}

/**
 * May this job run here? `groupFromFork` matters for `merge_group` only: false admits, true refuses, and null or
 * undefined (unmeasured) refuses. Returns `{ ok, why }`; `why` is one line for the job log.
 * @param {JobFacts} facts
 * @returns {Verdict}
 */
export function mayRun({ event, ref, workflowRef, repository, expectedRepository, groupFromFork, groupWhy }) {
  if (!expectedRepository) return { ok: false, why: 'refused: no expected repository in the image' };
  if (repository !== expectedRepository) return { ok: false, why: `refused: repository ${repository || '(unset)'}` };
  if (!event) return { ok: false, why: 'refused: event (unset)' };
  const row = ROWS.find((r) => r.event === event);
  if (!row) return { ok: false, why: `refused: event ${event}` };
  if (!row.ref(ref ?? '')) return { ok: false, why: `refused: ref ${ref || '(unset)'} for event ${event}` };
  // GITHUB_WORKFLOW_REF is `<owner>/<repo>/.github/workflows/<file>@<ref>`: the workflow must be this repository's
  // own file at the run's own ref, so a reusable workflow from elsewhere, or a file from another ref, is refused.
  const prefix = `${expectedRepository}/.github/workflows/`;
  const at = (workflowRef ?? '').lastIndexOf('@');
  const path = at < 0 ? '' : workflowRef.slice(0, at);
  if (!path.startsWith(prefix) || workflowRef.slice(at + 1) !== ref) {
    return { ok: false, why: `refused: workflow ref ${workflowRef || '(unset)'}` };
  }
  const file = path.slice(prefix.length);
  if (!row.workflows.includes(file)) return { ok: false, why: `refused: workflow ${file} for event ${event}` };
  if (event === 'merge_group') {
    if (groupFromFork === true) return { ok: false, why: 'refused: the merge group holds a pull request from a fork' };
    if (groupFromFork !== false) {
      return { ok: false, why: `refused: the merge group's pull requests are unmeasured${groupWhy ? ` (${groupWhy})` : ''}` };
    }
  }
  return { ok: true, why: `admitted: ${event} ${ref} ${file}` };
}

/**
 * The pull requests a merge group holds, measured. `commits` are the shas between `main` and the group's head, as the
 * compare API lists them; `queueRefs` are the queue's refs with the commit each points at. Every commit must be the
 * head of exactly one queue ref of `main`, the group's own head must map to the pull request its ref names, and the
 * set must stay within GROUP_MEMBERS_MAX. Anything else is `unmeasured`, with the reason.
 * @param {string[]} commits
 * @param {QueueRef[]} queueRefs
 * @param {string} headSha
 * @param {number} headPr
 * @returns {{ prs: number[] } | { unmeasured: string }}
 */
export function groupMembers(commits, queueRefs, headSha, headPr) {
  if (!Array.isArray(commits) || commits.length === 0) return { unmeasured: 'no commit between main and the group head' };
  if (!commits.includes(headSha)) return { unmeasured: 'the group head is not among its commits' };
  /** @type {Map<string, Set<number>>} */
  const bySha = new Map();
  for (const r of queueRefs ?? []) {
    const n = prNumberOfQueueRef(r?.ref);
    if (n === null || !SHA.test(r?.sha ?? '')) continue;
    if (!bySha.has(r.sha)) bySha.set(r.sha, new Set());
    bySha.get(r.sha).add(n);
  }
  const prs = new Set();
  for (const c of commits) {
    const owners = bySha.get(c);
    if (!owners || owners.size !== 1) return { unmeasured: `commit ${String(c).slice(0, 12)} has ${owners ? owners.size : 0} queue refs` };
    const [n] = owners;
    if (c === headSha && n !== headPr) return { unmeasured: `the group head maps to #${n}, not #${headPr}` };
    prs.add(n);
  }
  if (prs.size > GROUP_MEMBERS_MAX) return { unmeasured: `${prs.size} pull requests in one group` };
  return { prs: [...prs].sort((a, b) => a - b) };
}

/**
 * @typedef {{ pr: (n: number) => Promise<{ headRepository: string }>,
 *   groupCommits: (headSha: string) => Promise<string[]>, queueRefs: () => Promise<QueueRef[]> }} Reader
 */

/**
 * Gather the inputs from the runner's environment and decide. The reader is asked only for a merge group: its
 * commits since `main`, the queue's refs, and then each member pull request's head repository. Any throw, any
 * unreadable answer and any member that is not this repository's own refuses.
 * @param {Record<string, string | undefined>} env
 * @param {string} expectedRepository
 * @param {Reader} read
 * @returns {Promise<Verdict>}
 */
export async function decideHook(env, expectedRepository, read) {
  /** @type {JobFacts} */
  const input = {
    event: env.GITHUB_EVENT_NAME ?? '',
    ref: env.GITHUB_REF ?? '',
    workflowRef: env.GITHUB_WORKFLOW_REF ?? '',
    repository: env.GITHUB_REPOSITORY ?? '',
    expectedRepository,
    groupFromFork: null,
  };
  if (input.event === 'merge_group') {
    const measured = await measureGroup(env, expectedRepository, read);
    input.groupFromFork = measured.fromFork;
    if (measured.why) input.groupWhy = measured.why;
  }
  return mayRun(input);
}

/** @returns {Promise<{ fromFork: boolean | null, why?: string }>} */
async function measureGroup(env, expectedRepository, read) {
  const headPr = prNumberOfQueueRef(env.GITHUB_REF);
  const headSha = env.GITHUB_SHA ?? '';
  if (headPr === null) return { fromFork: null, why: 'no pull request in the queue ref' };
  if (!SHA.test(headSha)) return { fromFork: null, why: 'no group head commit' };
  let members;
  try {
    members = groupMembers(await read.groupCommits(headSha), await read.queueRefs(), headSha, headPr);
  } catch (err) {
    return { fromFork: null, why: `the group could not be read: ${err?.message ?? err}` };
  }
  if ('unmeasured' in members) return { fromFork: null, why: members.unmeasured };
  for (const n of members.prs) {
    let headRepository;
    try {
      ({ headRepository } = await read.pr(n));
    } catch (err) {
      return { fromFork: null, why: `#${n} could not be read: ${err?.message ?? err}` };
    }
    if (typeof headRepository !== 'string' || headRepository === '') return { fromFork: null, why: `#${n} names no head repository` };
    if (headRepository !== expectedRepository) return { fromFork: true };
  }
  return { fromFork: false };
}

const API = 'https://api.github.com';
const HEADERS = { accept: 'application/vnd.github+json', 'user-agent': 'ci-runners-job-policy' };
/** Pages of queue refs read at most; more than this is no queue this repository keeps, and refuses. */
const REF_PAGES_MAX = 10;

async function getJson(url) {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return { body: await res.json(), link: res.headers.get('link') ?? '' };
}

/** @returns {Reader} */
export function apiReader(repository) {
  return {
    async pr(n) {
      const { body } = await getJson(`${API}/repos/${repository}/pulls/${n}`);
      return { headRepository: body?.head?.repo?.full_name ?? '' };
    },
    async groupCommits(headSha) {
      // The compare lists up to 250 commits; a group is a handful, so a truncated or diverged answer refuses.
      const { body } = await getJson(`${API}/repos/${repository}/compare/main...${headSha}`);
      const commits = Array.isArray(body?.commits) ? body.commits.map((c) => c?.sha) : null;
      if (body?.status !== 'ahead' || !commits || commits.length !== body?.total_commits) {
        throw new Error(`compare ${body?.status ?? 'unreadable'}`);
      }
      return commits;
    },
    async queueRefs() {
      /** @type {QueueRef[]} */
      const out = [];
      let url = `${API}/repos/${repository}/git/matching-refs/heads/gh-readonly-queue/main/?per_page=100`;
      for (let page = 0; url; page++) {
        if (page >= REF_PAGES_MAX) throw new Error('too many queue refs');
        const { body, link } = await getJson(url);
        if (!Array.isArray(body)) throw new Error('queue refs unreadable');
        for (const r of body) out.push({ ref: r?.ref ?? '', sha: r?.object?.sha ?? '' });
        url = /<([^>]+)>;\s*rel="next"/.exec(link)?.[1] ?? '';
      }
      return out;
    },
  };
}

async function main(argv) {
  if (argv[0] !== 'hook') {
    console.error('usage: job-policy.mjs hook');
    return 2;
  }
  let expected = '';
  try {
    expected = readFileSync(process.env.CCRC_POLICY_EXPECTED_FILE || '/opt/ccrc-ci/expected-repository', 'utf8').trim();
  } catch {
    expected = '';
  }
  const verdict = await decideHook(process.env, expected, apiReader(expected));
  console.log(`ci-runners job policy: ${verdict.why}`);
  return verdict.ok ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (err) => {
    console.error(`ci-runners job policy: refused: ${err?.message ?? err}`);
    process.exit(1);
  });
}
