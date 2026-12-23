// The browser job as ci.yml writes it, run through `browserJobRunner.ts` (issues #3589 and #4660;
// docs/superpowers/specs/2026-12-23-ci-browser-timing-design.md). These cases hold the runner to the truth: a green job is
// green, a red one is red for the reason named, and a runner that broke throws instead of answering. They name no step
// that is not in the job yet and read the timing list only to leave its files out, so a Timing step and a list may come.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  browserJobs, browserMatrix, browserSteps, browserTests, conditionOf, repoText, runsTab, timingList, STEP_MS, TEST_MS,
  type Attempt, type Call, type JobRun, type Step,
} from './browserJobRunner.js';

const shards = browserMatrix.shard.map((k) => `${k}/${browserMatrix.total[0]}`);
const stepsOf = (calls: Call[], file: string): string[] => calls.filter((c) => c.ran.includes(file)).map((c) => c.step);
const failed: Attempt = { state: 'failed' };
const passed: Attempt = { state: 'passed' };
/** A shard that runs only its Test step when all is well, so no listed file, and `count` of that step's files. */
const ordinaryShard = (runJob: ReturnType<typeof browserJobs>['runJob'], count = 1): { shard: string; files: string[] } => {
  const listed = (timingList() ?? []).map((e) => e.file.replace('pwa/', ''));
  for (const shard of shards) {
    const { calls } = runJob({ shard, event: 'merge_group' });
    const files = calls[0]?.ran.filter((f) => !listed.includes(f)) ?? [];
    if (calls.length === 1 && files.length >= count) return { shard, files: files.slice(0, count) };
  }
  throw new Error('every shard runs a listed file');
};

describe('the browser job, run as ci.yml writes it', () => {
  it('every shard is green when every file passes, and together they run each browser file once', () => {
    const { runJob } = browserJobs();
    const runs = shards.map((shard) => runJob({ shard, event: 'merge_group' }));
    expect(runs.map((r) => r.red)).toEqual(shards.map(() => false));
    expect(runs.flatMap((r) => r.calls.flatMap((c) => c.ran)).sort()).toEqual(browserTests());
    for (const event of ['pull_request', 'push', 'schedule', 'workflow_dispatch'] as const) {
      expect(runJob({ shard: '1/1', event }).red, event).toBe(false);
    }
    // The names the passing Runs & claims file reports are the ones its source gives its two timing cases.
    const source = repoText(`pwa/${runsTab.file}`) ?? '';
    const [suite, title] = runsTab.wide.split('1280px > ');
    expect(source).toContain(`describe(\`${suite}\${width}px\``);
    expect(source).toContain(`it('${title}'`);
    expect(source).toContain('for (const width of [1280, 390] as const)');
  }, TEST_MS);

  it('every vitest command of the job uses only options the stand-in models, its step due or not', () => {
    for (const step of browserSteps.filter((s) => s.run?.includes('/vitest run'))) {
      const { if: _, ...always } = step;
      const { calls } = browserJobs({ steps: [always] }).runJob({ shard: '1/1', event: 'merge_group' });
      expect(calls.map((c) => c.step)).toEqual([step.name]);
      expect(calls[0]?.opts['--config']).toEqual(['vitest.browser.config.ts']);
    }
  }, TEST_MS);

  it('a failed file reds the job on a pull request and gets one retry in the queue', () => {
    const { runJob, planRetry } = browserJobs();
    const { shard, files: [file = ''] } = ordinaryShard(runJob);
    const run = (event: 'pull_request' | 'merge_group', results: Attempt[]): JobRun => runJob({ shard, event, results: { [file]: results } });

    const onPull = run('pull_request', [failed, passed]);
    expect(onPull.red).toBe(true);
    expect(stepsOf(onPull.calls, file)).toEqual(['Test']);
    const flake = run('merge_group', [failed, passed]);
    expect(flake.red, 'its retry passed').toBe(false);
    expect(stepsOf(flake.calls, file)).toEqual(['Test', 'Retry failed files once']);
    expect(flake.calls.at(-1), 'the retry runs that file alone').toMatchObject({ named: [file], ran: [file] });
    const broken = run('merge_group', [failed]);
    expect(broken.red, 'its retry failed too').toBe(true);
    expect(stepsOf(broken.calls, file)).toEqual(['Test', 'Retry failed files once']);
    // A step left out by name does not run: with no retry, its judge finds no result and the job is red.
    const unrun = runJob({ shard, event: 'merge_group', results: { [file]: [failed, passed] }, unrun: 'Retry failed files once' });
    expect(unrun.red).toBe(true);
    expect(unrun.outcomes['Retry failed files once']).toBe('skipped');
    expect(stepsOf(unrun.calls, file)).toEqual(['Test']);

    expect(planRetry({ event: 'merge_group', failed: [file] })).toEqual({ red: false, verdict: 'retry', retry: [file] });
    expect(planRetry({ event: 'pull_request', failed: [file] })).toEqual({ red: true, verdict: 'red', retry: [] });
    expect(planRetry({ event: 'merge_group', failed: [file], held: [file] }), 'a quarantined file').toEqual({ red: false, verdict: 'green', retry: [] });
  }, TEST_MS);

  it('a change that cannot reach the browser tests runs none of them', () => {
    const { red, calls, outcomes } = browserJobs().runJob({ shard: '1/1', event: 'pull_request', reach: 'true' });
    expect({ red, calls }).toEqual({ red: false, calls: [] });
    expect(new Set(Object.values(outcomes)), 'every step is recorded as skipped').toEqual(new Set(['skipped']));
  }, TEST_MS);

  it('quarantined files run in their own step only, and their failure does not red the job', () => {
    const { runJob } = browserJobs();
    // As many as there are shards, so the ordinary shard is dealt one.
    const { shard, files: held } = ordinaryShard(runJob, shards.length);
    const results = Object.fromEntries(held.map((f) => [f, [failed]]));
    const runs = shards.map((s) => ({ s, ...runJob({ shard: s, event: 'merge_group', held, results }) }));
    for (const f of held) expect(runs.flatMap((r) => stepsOf(r.calls, f)), f).toEqual(['Quarantined files']);
    expect(runs.flatMap((r) => r.calls.flatMap((c) => c.ran)).sort()).toEqual(browserTests());
    const own = runs.find((r) => r.s === shard);
    expect(own?.outcomes['Quarantined files']).toBe('failure');
    expect(own?.red).toBe(false);
  }, TEST_MS);

  it('the split is the one in pwa/browser/slowFirst.ts, not a copy of it', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-browser-job-root-'));
    try {
      cpSync(path.resolve(__dirname, '../../.github/ci'), path.join(root, '.github/ci'), { recursive: true });
      mkdirSync(path.join(root, 'pwa/browser'), { recursive: true });
      for (const f of ['a', 'b', 'c']) writeFileSync(path.join(root, `pwa/browser/${f}.browser.test.ts`), '');
      // A split no real sharder makes: the last shard gets everything.
      writeFileSync(path.join(root, 'pwa/browser/slowFirst.ts'), 'export const balancedShard = (files: string[], index: number, count: number): string[] => (index === count ? files : []);\n');
      const { runJob } = browserJobs({ root });
      const ran = (shard: string): string[] | undefined => runJob({ shard, event: 'merge_group' }).calls[0]?.ran;
      expect(ran('3/3')).toEqual(browserTests(root));
      expect(ran('1/3')).toEqual([]);
      rmSync(path.join(root, 'pwa/browser/slowFirst.ts'));
      expect(() => ran('1/3'), 'and a stand-in that cannot load it breaks, it does not red the job').toThrow(/step "Test": the stand-in for vitest broke[^]*slowFirst/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, TEST_MS);
});

describe('the runner itself', () => {
  const at = { shard: '1/1', event: 'merge_group' } as const;
  const run = (...steps: Step[]): JobRun => browserJobs({ steps }).runJob(at);
  const no: Step = { name: 'no', id: 'no', run: 'exit 3' };

  it('a step runs after a failure only when its condition says so, and a failure it may have reds nothing', () => {
    const after = run(no, { name: 'plain', run: ':' }, { name: 'gated', if: "github.event_name == 'merge_group'", run: ':' },
      { name: 'wrapped', if: "${{ !cancelled() && steps.no.outcome == 'failure' }}", run: ':' });
    expect(after).toMatchObject({ red: true, outcomes: { no: 'failure', plain: 'skipped', gated: 'skipped', wrapped: 'success' } });
    const may = run({ ...no, 'continue-on-error': true }, { name: 'next', if: "steps.no.conclusion == 'success' && steps.no.outcome != 'success'", run: ':' });
    expect(may).toMatchObject({ red: false, outcomes: { no: 'failure', next: 'success' } });
    const off = run({ id: 'off', if: "github.event_name == 'push'", run: 'exit 3' }, { name: 'judge', if: "steps.off.outcome == 'skipped'", run: 'exit 3' });
    expect(off).toMatchObject({ red: true, outcomes: { off: 'skipped', judge: 'failure' } });
  }, TEST_MS);

  it('a condition, a step key, an option or a value it does not model throws, on a step that is due or not', () => {
    expect(browserSteps.flatMap(conditionOf).length).toBeGreaterThan(0);
    for (const bad of ["github.event_name == 'push' || github.event_name == 'merge_group'", 'always()', 'success()', "startsWith(github.event_name, 'm')", 'false',
      "!cancelled() && (github.event_name == 'push')", "github.event_name == 'merge_group' &&"]) {
      expect(() => run(no, { name: 'odd', if: bad, run: ':' }), bad).toThrow(/step "odd": this runner cannot read the condition/);
    }
    expect(() => run({ name: 'odd', if: "github.actor == 'x'", run: ':' })).toThrow(/does not know the value of github\.actor/);
    expect(() => run({ name: 'odd', 'continue-on-error': '${{ true }}', run: ':' })).toThrow(/step "odd": this runner cannot read continue-on-error/);
    expect(() => run({ name: 'odd', shell: 'sh', run: ':' } as Step)).toThrow(/step "odd": this runner does not model shell/);
    const vitest = (args: string): JobRun => run({ name: 'odd', run: `./node_modules/.bin/vitest run ${args}`, 'working-directory': 'pwa' });
    expect(vitest('--config vitest.browser.config.ts --maxWorkers 1').calls[0]?.opts).toEqual({ '--config': ['vitest.browser.config.ts'], '--maxWorkers': ['1'] });
    expect(() => vitest('--config vitest.browser.config.ts --retry=1')).toThrow(/stand-in for vitest broke[^]*the vitest option --retry=1/);
    expect(() => vitest('--maxWorkers=1')).toThrow(/stand-in for vitest broke[^]*--config missing/);
    expect(() => browserJobs().runJob({ ...at, unrun: 'gone' })).toThrow('no step to leave out: gone');
    expect(() => browserJobs().runJob({ ...at, held: ['browser/gone.browser.test.ts'] })).toThrow('no such browser test file: browser/gone.browser.test.ts');
  }, TEST_MS);

  it('a child that hangs is killed with its whole group, and one that dies or cannot start throws: neither is a red job', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'ccrc-browser-job-hang-'));
    try {
      // It ignores the polite signal and waits on a child of its own, whose pid it leaves.
      const hung: Step = { name: 'hung', 'continue-on-error': true, run: `trap '' TERM; sleep 300 & echo $! > '${dir}/pid'; echo waiting; wait` };
      const from = Date.now();
      expect(() => browserJobs({ steps: [hung], stepMs: 1_500 }).runJob(at)).toThrow(/step "hung" did not run to its end:[^]*ETIMEDOUT[^]*limit 1500 ms[^]*waiting/);
      expect(Date.now() - from).toBeLessThan(TEST_MS / 4);
      const grandchild = Number(readFileSync(path.join(dir, 'pid'), 'utf8'));
      expect(grandchild).toBeGreaterThan(1);
      await expect.poll(() => { try { return process.kill(grandchild, 0); } catch { return false; } }, { timeout: STEP_MS, message: 'its own child is gone too' }).toBe(false);

      // One test's jobs share a limit: the step it leaves too little for is cut there, and the next does not start.
      const both = browserJobs({ steps: [{ name: 'slow', run: 'sleep 300' }], jobsMs: 1_500 });
      expect(() => both.runJob(at)).toThrow(/step "slow" did not run to its end:[^]*ETIMEDOUT/);
      expect(() => both.runJob(at)).toThrow(/step "slow" did not start/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    expect(() => run({ name: 'shot', run: 'kill -9 $$' })).toThrow(/step "shot" did not run to its end: killed by SIGKILL/);
    expect(() => run({ name: 'child shot', run: "bash -c 'kill -9 $$'; :" })).toThrow(/step "child shot" did not run to its end: the shell exited 137/);
    expect(() => run({ name: 'no command', run: 'no-such-command-here' })).toThrow(/step "no command" did not run to its end: the shell exited 127/);
    expect(() => run({ name: 'no start', run: ':', 'working-directory': 'no-such-directory' })).toThrow(/step "no start" did not run to its end:[^]*ENOENT/);
    expect(existsSync(dir)).toBe(false);
  }, TEST_MS);
});
