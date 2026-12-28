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
/** Runs `check` in a small tree of its own: the real ci.yml, or one whose browser job is `job`, with the real scripts and
 *  the browser files a, b and c. */
const inTree = (check: (root: string) => void, job?: object): void => {
  const root = mkdtempSync(path.join(tmpdir(), 'ccrc-browser-job-root-'));
  try {
    cpSync(path.resolve(__dirname, '../../.github/ci'), path.join(root, '.github/ci'), { recursive: true });
    mkdirSync(path.join(root, '.github/workflows'));
    writeFileSync(path.join(root, '.github/workflows/ci.yml'), job ? JSON.stringify({ jobs: { 'browser-pwa': job } }) : repoText('.github/workflows/ci.yml') ?? '');
    mkdirSync(path.join(root, 'pwa/browser'), { recursive: true });
    for (const f of ['a', 'b', 'c']) writeFileSync(path.join(root, `pwa/browser/${f}.browser.test.ts`), '');
    check(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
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
    // vitest exits 0 on both of these retries, so it is the judge that says no.
    for (const state of ['none', 'skipped'] as const) {
      const unproved = run('merge_group', [failed, { state }]);
      expect(unproved, `its retry: ${state}`).toMatchObject({ red: true, outcomes: { 'Retry failed files once': 'success', 'Judge the retry': 'failure' } });
      expect(stepsOf(unproved.calls, file)).toEqual(['Test', 'Retry failed files once']);
    }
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
    inTree((root) => {
      // A split no real sharder makes: the last shard gets everything.
      writeFileSync(path.join(root, 'pwa/browser/slowFirst.ts'), 'export const balancedShard = (files: string[], index: number, count: number): string[] => (index === count ? files : []);\n');
      const { runJob } = browserJobs({ root });
      const ran = (shard: string): string[] | undefined => runJob({ shard, event: 'merge_group' }).calls[0]?.ran;
      expect(ran('3/3')).toEqual(browserTests(root));
      expect(ran('1/3')).toEqual([]);
      rmSync(path.join(root, 'pwa/browser/slowFirst.ts'));
      expect(() => ran('1/3'), 'and a stand-in that cannot load it breaks, it does not red the job').toThrow(/step "Test": the stand-in for vitest broke[^]*slowFirst/);
    });
  }, TEST_MS);
});

describe('the runner itself', () => {
  const at = { shard: '1/1', event: 'merge_group' } as const;
  const run = (...steps: Step[]): JobRun => browserJobs({ steps }).runJob(at);
  const no: Step = { name: 'no', id: 'no', run: 'exit 3' };
  const vitest = (args: string): Step => ({ name: 'odd', run: `./node_modules/.bin/vitest ${args}`, 'working-directory': 'pwa' });

  it('a step runs after a failure only when its condition says so, and a failure it may have reds nothing', () => {
    const after = run(no, { name: 'plain', run: ':' }, { name: 'gated', if: "github.event_name == 'merge_group'", run: ':' },
      { name: 'wrapped', if: "${{ !cancelled() && steps.no.outcome == 'failure' }}", run: ':' });
    expect(after).toMatchObject({ red: true, outcomes: { no: 'failure', plain: 'skipped', gated: 'skipped', wrapped: 'success' } });
    const may = run({ ...no, 'continue-on-error': true }, { name: 'next', if: "steps.no.conclusion == 'success' && steps.no.outcome != 'success'", run: ':' });
    expect(may).toMatchObject({ red: false, outcomes: { no: 'failure', next: 'success' } });
    const off = run({ id: 'off', if: "github.event_name == 'push'", run: 'exit 3' }, { name: 'judge', if: "steps.off.outcome == 'skipped'", run: 'exit 3' });
    expect(off).toMatchObject({ red: true, outcomes: { off: 'skipped', judge: 'failure' } });
  }, TEST_MS);

  it('a condition or a step key it does not model throws, on a step that is due or not; a value or a vitest option throws when its step is due', () => {
    expect(browserSteps.flatMap(conditionOf).length).toBeGreaterThan(0);
    for (const bad of ["github.event_name == 'push' || github.event_name == 'merge_group'", 'always()', 'success()', "startsWith(github.event_name, 'm')", 'false',
      "!cancelled() && (github.event_name == 'push')", "github.event_name == 'merge_group' &&"]) {
      expect(() => run(no, { name: 'odd', if: bad, run: ':' }), bad).toThrow(/step "odd": this runner cannot read the condition/);
    }
    expect(() => run({ name: 'odd', if: "github.actor == 'x'", run: ':' })).toThrow(/does not know the value of github\.actor/);
    expect(() => run({ name: 'odd', 'continue-on-error': '${{ true }}', run: ':' })).toThrow(/step "odd": this runner cannot read continue-on-error/);
    expect(() => run({ name: 'odd', shell: 'sh', run: ':' } as Step)).toThrow(/step "odd": this runner does not model shell/);
    expect(run(vitest('run --config vitest.browser.config.ts --maxWorkers 1')).calls[0]?.opts).toEqual({ '--config': ['vitest.browser.config.ts'], '--maxWorkers': ['1'] });
    const retries = vitest('run --config vitest.browser.config.ts --retry=1');
    expect(() => run(retries)).toThrow(/stand-in for vitest broke[^]*the vitest option --retry=1/);
    expect(() => run(vitest('run --config vitest.browser.config.ts --exclude'))).toThrow(/stand-in for vitest broke[^]*the vitest option --exclude/);
    expect(() => run(vitest('run --maxWorkers=1'))).toThrow(/stand-in for vitest broke[^]*--config missing/);
    expect(() => run(vitest('list --config vitest.browser.config.ts'))).toThrow(/stand-in for vitest broke[^]*not modelled: vitest list/);
    const actor: Step = { name: 'odd', env: { WHO: '${{ github.actor }}' }, run: ':' };
    expect(() => run(actor)).toThrow(/does not know the value of github\.actor/);
    for (const step of [retries, actor]) {
      expect(run({ ...step, if: "github.event_name == 'push'" }), 'not due, so nothing of it runs').toMatchObject({ red: false, outcomes: { odd: 'skipped' } });
    }
  }, TEST_MS);

  it('a due step that uses another action, or a name of GitHub\'s that is not set here, throws', () => {
    const push = "github.event_name == 'push'";
    for (const uses of ['actions/cache@v5', './.github/actions/timing', undefined]) {
      expect(() => run({ name: 'odd', uses }), String(uses)).toThrow(`step "odd": this runner does not model ${uses ?? 'a step that runs nothing'}`);
      expect(run({ name: 'odd', uses, if: push }).outcomes).toEqual({ odd: 'skipped' });
    }
    expect(run({ name: 'keep', uses: 'actions/upload-artifact@v7' })).toMatchObject({ red: false, outcomes: { keep: 'success' } });

    for (const [name, command] of Object.entries({
      GITHUB_STEP_SUMMARY: 'echo x >> "$GITHUB_STEP_SUMMARY"', GITHUB_ENV: 'echo A=b >> $GITHUB_ENV', GITHUB_PATH: 'echo /x >> "${GITHUB_PATH}"',
      GITHUB_WORKSPACE: 'cd "$GITHUB_WORKSPACE/pwa"', CI: '[ "${CI:-}" = true ]',
    })) {
      // Each would otherwise be an empty name to the shell, and some of them a step that says no.
      expect(() => run({ name: 'odd', run: `:\n${command}` }), name).toThrow(`step "odd": its command uses ${name}, which this runner does not set`);
      expect(run({ name: 'odd', run: command, if: push }).outcomes).toEqual({ odd: 'skipped' });
    }
    const fine = '# CI has $GITHUB_ENV here\n[ "$CI" = own ] && [ -z "$CI_LEG" ] && echo a=b >> "$GITHUB_OUTPUT"';
    expect(run({ name: 'fine', env: { CI: 'own' }, run: fine })).toMatchObject({ red: false, outcomes: { fine: 'success' } });
  }, TEST_MS);

  it('a job, an output or a file it cannot read throws', () => {
    const split = browserSteps.find((s) => s.run?.includes('retry.mjs quarantine '));
    for (const [job, why] of [
      [{ steps: [no] }, 'the browser job has no step that runs retry.mjs quarantine'],
      [{ steps: [split], 'continue-on-error': true }, 'the browser job: this runner does not model continue-on-error'],
      [{ steps: [split], defaults: { run: { shell: 'sh' } } }, 'the browser job: this runner does not model defaults'],
    ] as const) inTree((root) => expect(() => browserJobs({ root }), why).toThrow(why), { strategy: browserMatrix, ...job });
    inTree((root) => expect(browserJobs({ root }).runJob(at), 'and the split alone is a job it can run').toMatchObject({ red: false, calls: [] }), { steps: [split] });

    expect(() => run({ name: 'odd', run: 'echo no equals sign >> "$GITHUB_OUTPUT"' })).toThrow('step "odd": this runner cannot read the output line: no equals sign');
    const { runJob, planRetry } = browserJobs();
    const gone = 'browser/gone.browser.test.ts';
    expect(() => runJob({ ...at, unrun: 'gone' })).toThrow('no step to leave out: gone');
    for (const ask of [() => runJob({ ...at, held: [gone] }), () => runJob({ ...at, results: { [gone]: [failed] } }), () => planRetry({ event: 'merge_group', failed: [gone] })]) {
      expect(ask).toThrow(`no such browser test file: ${gone}`);
    }
  }, TEST_MS);

  it('a retry plan that broke throws: it is no red plan', () => {
    inTree((root) => {
      const { planRetry } = browserJobs({ root });
      const plan = (): unknown => planRetry({ event: 'merge_group', failed: ['browser/a.browser.test.ts'] });
      expect(plan(), 'one file in three is a break, not a flake').toEqual({ red: true, verdict: 'red', retry: [] });
      const script = path.join(root, '.github/ci/retry.mjs');
      writeFileSync(script, "import './gone.mjs';\n");
      expect(plan, 'one that cannot load').toThrow(/retry\.mjs plan wrote no verdict[^]*ERR_MODULE_NOT_FOUND/);
      writeFileSync(script, "throw new Error('the plan broke');\n");
      expect(plan, 'one that throws').toThrow(/retry\.mjs plan wrote no verdict[^]*the plan broke/);
    });
  }, TEST_MS);

  it('the reporter gets each file\'s state and its cases, and nothing of a file with no result', () => {
    inTree((root) => {
      writeFileSync(path.join(root, 'pwa', runsTab.file), '');
      // It writes down all it is handed.
      writeFileSync(path.join(root, 'pwa/seen.mjs'), `import { writeFileSync } from 'node:fs';
import path from 'node:path';
export default class {
  seen = {};
  onTestModuleEnd(m) {
    const cases = Object.fromEntries([...m.children.allTests()].map((t) => [t.fullName, t.result().state]));
    this.seen[path.relative(process.cwd(), m.moduleId)] = { state: m.state(), cases };
  }
  onTestRunEnd() { writeFileSync('seen.json', JSON.stringify(this.seen)); }
}
`);
      const { runJob } = browserJobs({ root, steps: [vitest('run --config vitest.browser.config.ts --reporter=./seen.mjs')] });
      const [a, b, c] = ['a', 'b', 'c'].map((f) => `browser/${f}.browser.test.ts`) as [string, string, string];
      const seen = (results: Record<string, Attempt[]>, red: boolean): unknown => {
        const job = runJob({ ...at, results });
        expect({ red: job.red, ran: job.calls[0]?.ran }).toEqual({ red, ran: [a, b, c, runsTab.file] });
        return JSON.parse(readFileSync(path.join(root, 'pwa/seen.json'), 'utf8'));
      };
      const plain = { state: 'passed', cases: {} };
      expect(seen({}, false), 'the Runs & claims file passes with its two timing cases').toEqual({
        [a]: plain, [b]: plain, [c]: plain, [runsTab.file]: { state: 'passed', cases: { [runsTab.wide]: 'passed', [runsTab.narrow]: 'passed' } },
      });
      const mixed: Attempt = { state: 'failed', cases: { one: 'failed', two: 'passed', three: 'skipped' } };
      const half: Attempt = { state: 'passed', cases: { [runsTab.wide]: 'skipped' } };
      expect(seen({ [a]: [mixed], [b]: [{ state: 'skipped' }], [c]: [{ state: 'none' }], [runsTab.file]: [half] }, true)).toEqual({
        [a]: mixed, [b]: { state: 'skipped', cases: {} }, [runsTab.file]: half,
      });
    });
  }, TEST_MS);

  it('each job has a folder of its own, its home too, and it is gone afterwards, also when the job throws', () => {
    inTree((root) => {
      const { runJob } = browserJobs({ root, steps: [{ name: 'end', id: 'end', run: `printf '%s\\n' "$HOME" "$RUNNER_TEMP" >> seen; exit $(cat end)` }] });
      for (const end of ['0', '3', '126']) {
        writeFileSync(path.join(root, 'end'), end);
        if (end === '126') expect(() => runJob(at)).toThrow(/step "end" did not run to its end/);
        else expect(runJob(at).red).toBe(end === '3');
      }
      const seen = readFileSync(path.join(root, 'seen'), 'utf8').trim().split('\n');
      const homes = seen.filter((_, k) => k % 2 === 0);
      expect(seen.filter((_, k) => k % 2 === 1), 'the home is the folder').toEqual(homes);
      expect(new Set(homes).size, 'one folder for each job').toBe(3);
      expect(homes.filter((h) => existsSync(h))).toEqual([]);
    });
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
    expect(() => run({ name: 'no program', run: '/' })).toThrow(/step "no program" did not run to its end: the shell exited 126/);
    expect(() => run({ name: 'no start', run: ':', 'working-directory': 'no-such-directory' })).toThrow(/step "no start" did not run to its end:[^]*ENOENT/);
    expect(existsSync(dir)).toBe(false);
  }, TEST_MS);
});

describe('a browser timing check runs alone', () => {
  // @promise OVD-S166
  it.fails('a listed browser file runs in one shard\'s Timing step after Test, alone, and in no Test step, for any number of shards', () => {
    const { runJob } = browserJobs();
    const names = browserSteps.map((s) => s.name ?? '');
    expect(names, 'the browser job has a Timing step').toContain('Timing');
    expect(names.indexOf('Timing')).toBeGreaterThan(names.indexOf('Test'));
    // Test's own conditions, so a change that cannot reach the browser tests runs neither; and never in a cancelled run.
    const terms = (name: string): string[] => conditionOf(browserSteps.find((s) => s.name === name));
    expect(terms('Timing')).toEqual(expect.arrayContaining([...terms('Test'), '!cancelled()']));

    const listed = (timingList() ?? []).map((e) => e.file.replace('pwa/', '')).sort();
    const inTiming = (calls: Call[]): string[] => calls.filter((c) => c.step === 'Timing').flatMap((c) => c.ran);
    for (const total of [1, 2, 5, 7]) {
      const jobs = Array.from({ length: total }, (_, k) => runJob({ shard: `${k + 1}/${total}`, event: 'merge_group' }));
      expect(jobs.filter((j) => j.red), `of ${total} shards, none is red, with a listed file or without one`).toEqual([]);
      const runs = jobs.map((j) => j.calls);
      const timed = runs.flatMap(inTiming).sort();
      expect(timed.filter((f) => f === runsTab.file), `of ${total} shards, one Timing step has the file`).toEqual([runsTab.file]);
      for (const calls of runs) {
        expect(calls.map((c) => c.step), 'Test, then Timing on the shard that was dealt a file').toEqual(inTiming(calls).length > 0 ? ['Test', 'Timing'] : ['Test']);
        for (const c of calls.filter((x) => x.step === 'Timing')) {
          expect(Object.keys(c.opts).sort(), 'no vitest shard, and nothing that leaves out a case').toEqual(['--config', '--maxWorkers', '--no-file-parallelism', '--reporter']);
          expect(c.opts['--maxWorkers'], 'one worker').toEqual(['1']);
          expect(c.opts['--config'], 'the config of the Test step').toEqual(calls.at(0)?.opts['--config']);
        }
      }
      expect(runs.flatMap((calls) => calls.filter((c) => c.step === 'Test').flatMap((c) => c.ran)).filter((f) => listed.includes(f)), 'no Test step has a listed file').toEqual([]);
      expect(timed, 'the Timing steps have the listed files, each once, and nothing beside them').toEqual(listed);
    }

    // On every event the job runs on, also when an ordinary file fails, and past its retry where it gets one.
    const ordinary = browserTests().find((f) => !listed.includes(f)) ?? '';
    const results = { [ordinary]: [failed] };
    for (const event of ['pull_request', 'merge_group', 'push', 'schedule', 'workflow_dispatch'] as const) {
      expect(inTiming(runJob({ shard: '1/1', event, results }).calls), `${event}: Timing still runs`).toContain(runsTab.file);
    }
    expect(runJob({ shard: '1/1', event: 'pull_request', reach: 'true' }), 'a change that cannot reach the browser tests').toMatchObject({ red: false, calls: [] });
  }, TEST_MS);

  // @promise OVD-S167
  it.fails('each browser file has one place across the Test, Timing and Quarantined steps, and a listed file\'s place is Timing', () => {
    const { runJob } = browserJobs();
    const suite = browserTests();
    expect(browserMatrix.shard, 'the job runs shards 1/n to n/n').toEqual(Array.from({ length: browserMatrix.total.at(0) ?? 0 }, (_, k) => k + 1));
    // Every shard's steps put together: which step runs which file.
    const places = (held: string[]): { step: string; file: string }[] => shards.flatMap((shard) => {
      const { red, calls } = runJob({ shard, event: 'merge_group', held });
      expect(red, `shard ${shard}, with every file passing`).toBe(false);
      return calls.flatMap((c) => c.ran.map((f) => ({ step: c.step, file: f })));
    });
    const at = (placed: { step: string; file: string }[], step: string): string[] => placed.filter((p) => p.step === step).map((p) => p.file).sort();

    const plain = places([]);
    expect(plain.map((p) => p.file).sort(), 'each browser file has one place').toEqual(suite);
    expect(plain.filter((p) => p.file === runsTab.file).map((p) => p.step), 'and the Runs & claims file has it in the Timing step').toEqual(['Timing']);
    const listed = (timingList() ?? []).map((e) => e.file.replace('pwa/', '')).sort();
    expect(at(plain, 'Timing')).toEqual(listed);

    // Quarantined files, more than one so that a second deal would lose some; then a listed file among them.
    const ordinary = suite.filter((f) => !listed.includes(f)).slice(0, 3);
    for (const held of [ordinary, [...ordinary, runsTab.file].sort()]) {
      const placed = places(held);
      expect(placed.map((p) => p.file).sort(), 'each browser file still has one place').toEqual(suite);
      expect(at(placed, 'Quarantined files'), 'a quarantined file has it in the Quarantined step').toEqual(held);
      expect(at(placed, 'Timing')).toEqual(listed.filter((f) => !held.includes(f)));
    }
  }, TEST_MS);

  // @promise OVD-S168
  it.fails('a listed browser file that fails reds its job and is not retried, on a pull request or in the queue', () => {
    const { runJob, planRetry } = browserJobs();
    const { file, wide, narrow } = runsTab;
    const other = 'Show more with the keyboard, past the page boundaries > keeps the focus on Show more while a page reads, says what each press added, and ends on the first new row';
    const passing = { [wide]: 'passed', [narrow]: 'passed', [other]: 'passed' } as const;
    // The shard that runs the file.
    const shard = shards.find((s) => stepsOf(runJob({ shard: s, event: 'merge_group' }).calls, file).length > 0) ?? '';

    // Control: an ordinary file of that shard that fails once is retried in the queue, where its second attempt clears the job.
    const ordinary = runJob({ shard, event: 'merge_group' }).calls.at(0)?.ran.find((f) => f !== file) ?? '';
    const retried = runJob({ shard, event: 'merge_group', results: { [ordinary]: [failed, passed] } });
    expect(retried.red, 'an ordinary failure that passes on its retry').toBe(false);
    expect(stepsOf(retried.calls, ordinary)).toEqual(['Test', 'Retry failed files once']);

    // The listed file fails, in a timing case or in another of its cases. A second attempt would pass, and there is none.
    for (const event of ['merge_group', 'pull_request'] as const) {
      for (const failing of [narrow, other]) {
        const attempts: Attempt[] = [{ state: 'failed', cases: { ...passing, [failing]: 'failed' } }, { state: 'passed', cases: passing }];
        const { red, calls } = runJob({ shard, event, results: { [file]: attempts } });
        expect(red, `${event}: the job is red when this case fails: ${failing}`).toBe(true);
        expect(stepsOf(calls, file), `${event}: the file ran once, in the Timing step`).toEqual(['Timing']);
      }
    }

    // Nor would the queue's retry plan name it, were it to fail beside other files; and its failure is not lost.
    expect(planRetry({ event: 'merge_group', failed: [file, ordinary] })).toMatchObject({ red: true, retry: [] });
  }, TEST_MS);

  // @promise OVD-S169
  it.fails('a browser job whose listed file or named timing case did not run is red, and it is green when all of them passed', () => {
    const { runJob } = browserJobs();
    const { file, wide, narrow } = runsTab;
    const other = { 'Show more with the keyboard, past the page boundaries > keeps the focus on Show more while a page reads, says what each press added, and ends on the first new row': 'passed' } as const;
    const whole: Attempt = { state: 'passed', cases: { [wide]: 'passed', [narrow]: 'passed', ...other } };
    // The shard that runs the file.
    const shard = shards.find((s) => stepsOf(runJob({ shard: s, event: 'merge_group' }).calls, file).length > 0) ?? '';
    // The judge would still answer for a Timing step that may fail, so no result below shows it.
    const own = browserSteps.filter((s) => s.name === 'Timing' || s.run?.includes('retry.mjs timing '));
    expect(own.filter((s) => s['continue-on-error'] !== undefined).map((s) => s.name), 'neither Timing nor its judge may fail quietly').toEqual([]);
    for (const event of ['merge_group', 'pull_request', 'push', 'schedule', 'workflow_dispatch'] as const) {
      const red = (attempt: Attempt, unrun?: string): boolean => runJob({ shard, event, results: { [file]: [attempt] }, unrun }).red;
      expect(red(whole), `${event}: the file and both timing cases passed`).toBe(false);
      expect(red({ state: 'none' }), `${event}: the file reports no result`).toBe(true);
      // The rest is the judge's own answer, the same on every event it runs on.
      if (event !== 'merge_group' && event !== 'pull_request') continue;
      // vitest exits 0 on each of these, so nothing but the judge can say no.
      for (const name of [wide, narrow]) {
        expect(red({ ...whole, cases: { ...whole.cases, [name]: 'skipped' } }), `${event}: skipped: ${name}`).toBe(true);
        expect(red({ ...whole, cases: { [name]: 'passed', ...other } }), `${event}: the only timing case reported: ${name}`).toBe(true);
      }
      expect(red({ state: 'skipped', cases: { [wide]: 'skipped', [narrow]: 'skipped' } }), `${event}: the whole file was skipped`).toBe(true);
      expect(red(whole, 'Timing'), `${event}: the Timing step did not run`).toBe(true);
    }

    // The judge answers beside another file's trouble too: one that failed and passed its retry, and a quarantined one that failed.
    const listed = (timingList() ?? []).map((e) => e.file.replace('pwa/', ''));
    const ordinary = browserTests().find((f) => !listed.includes(f)) ?? '';
    const skipped: Attempt = { ...whole, cases: { ...whole.cases, [wide]: 'skipped' } };
    const beside = (attempts: Attempt[], held: string[]): JobRun => runJob({ shard: '1/1', event: 'merge_group', held, results: { [ordinary]: attempts, [file]: [skipped] } });
    const retried = beside([failed, passed], []);
    expect(stepsOf(retried.calls, ordinary)).toEqual(['Test', 'Retry failed files once']);
    expect(retried.red, 'a skipped timing case, after another file passed its retry').toBe(true);
    const quarantined = beside([failed], [ordinary]);
    expect(stepsOf(quarantined.calls, ordinary)).toEqual(['Quarantined files']);
    expect(quarantined.red, 'a skipped timing case, beside a quarantined file').toBe(true);
  }, TEST_MS);

  // @promise OVD-S170
  it.fails('the browser timing list names the Runs & claims file with both of its timing cases, and only files that exist', () => {
    type Entry = { file: string; cases: { pattern: string }[] };
    const list: Entry[] = timingList() ?? [];
    expect(list.length, 'entries in pwa/browser/timing-files.json').toBeGreaterThan(0);
    const file = `pwa/${runsTab.file}`;
    const timing = [runsTab.wide, runsTab.narrow];
    // Both are still the file's own names for them: its 200-run block, which its width names, and the case in it.
    const [block = '', title = ''] = runsTab.wide.split('1280px > ');
    for (const text of [`describe(\`${block}\${width}px\``, `it('${title}'`]) expect(repoText(file)).toContain(text);
    const faults = (entries: Entry[]): string[] => [
      ...timing.filter((name) => !entries.some((e) => e.file === file && e.cases.some((c) => new RegExp(c.pattern).test(name)))).map((name) => `not listed: ${name}`),
      ...entries.filter((e) => repoText(e.file) === null).map((e) => `no such file: ${e.file}`),
      ...entries.filter((e) => e.cases.length === 0 || e.cases.some((c) => !c.pattern)).map((e) => `names no case: ${e.file}`),
    ];
    expect(faults(list)).toEqual([]);
    // The check can fail, in each of its ways, over the real list.
    const own = list.filter((e) => e.file === file);
    const rest = list.filter((e) => e.file !== file);
    expect(faults(rest), 'the file left out').toEqual(timing.map((name) => `not listed: ${name}`));
    for (const name of timing) {
      const without = own.map((e) => ({ ...e, cases: e.cases.filter((c) => !new RegExp(c.pattern).test(name)) }));
      expect(faults([...rest, ...without]), 'one timing case left out').toEqual([`not listed: ${name}`]);
    }
    expect(faults([...list, { file: 'pwa/browser/gone.browser.test.ts', cases: [{ pattern: 'x' }] }])).toEqual(['no such file: pwa/browser/gone.browser.test.ts']);
    const unlisted = `pwa/${browserTests().find((f) => !list.some((e) => e.file === `pwa/${f}`))}`;
    expect(faults([...list, { file: unlisted, cases: [] }])).toEqual([`names no case: ${unlisted}`]);
  });
});
