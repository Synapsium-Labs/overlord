// A browser timing check runs alone (issues #3589 and #4660; docs/superpowers/specs/2026-12-23-ci-browser-timing-design.md):
// the guards of the browser half of the mechanism, against fixture lists. `browser-timing-isolation.test.ts` states the
// outcome over the real list; until that list exists, this file is what holds the split, the two steps and the judge.
// The rules both lists share are in ci-timing.test.ts.
//
// Most cases RUN the browser job: `browserJobRunner.ts` takes ci.yml's own steps over a small tree with a copy of
// `.github/ci` and seven browser files. The tree's sharder is a plain deal, since the split is what is under test, not
// pwa/browser/slowFirst.ts.
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { splitFound, timingListProblems, TIMING_LISTS } from '../../.github/ci/timing.mjs';
import { browserJobs, browserSteps, conditionOf, repoText, TEST_MS, type Attempt, type Call, type JobRun } from './browserJobRunner.js';
import { mkTmp } from './tmpHelpers.js';

const REPO = path.resolve(__dirname, '../..');
const [A, B, C, D, E] = ['a', 'b', 'c', 'd', 'e'].map((n) => `browser/fx-${n}.browser.test.ts`) as [string, string, string, string, string];
const T1 = 'browser/fx-timing-one.browser.test.ts';
const T2 = 'browser/fx-timing-two.browser.test.tsx';
const FILES = [A, B, C, D, E, T1, T2];
const CASE = 'a fixture > draws inside its budget';
const OTHER = 'a fixture > another case';
const entry = (file: string): { file: string; cases: { pattern: string }[] } => ({ file: `pwa/${file}`, cases: [{ pattern: '> draws inside its budget$' }] });
const LIST = [entry(T1), entry(T2)];
const JUDGE = 'Judge the timing files';

/** A tree with ci.yml, the real CI scripts, seven browser files and, when given, a browser timing list (a string is
 *  written as it is). */
function tree(list?: object[] | string): string {
  const root = mkTmp('ccrc-ci-browser-timing-');
  cpSync(path.join(REPO, '.github/ci'), path.join(root, '.github/ci'), { recursive: true });
  writeFileSync(path.join(root, '.github/ci/quarantine.json'), '[]');
  mkdirSync(path.join(root, '.github/workflows'));
  writeFileSync(path.join(root, '.github/workflows/ci.yml'), repoText('.github/workflows/ci.yml') ?? '');
  mkdirSync(path.join(root, 'pwa/browser'), { recursive: true });
  writeFileSync(path.join(root, 'pwa/package.json'), '{"type":"module"}');
  writeFileSync(path.join(root, 'pwa/browser/slowFirst.ts'), 'export const balancedShard = (files, i, n) => files.filter((_, k) => k % n === i - 1);\n');
  for (const f of FILES) writeFileSync(path.join(root, 'pwa', f), '');
  if (list !== undefined) writeFileSync(path.join(root, TIMING_LISTS.browser.list), typeof list === 'string' ? list : JSON.stringify(list));
  return root;
}

const passing: Attempt = { state: 'passed', cases: { [CASE]: 'passed', [OTHER]: 'passed' } };
const PASS = { [T1]: [passing], [T2]: [passing] };
const ran = (calls: Call[], step: string): string[] => calls.filter((c) => c.step === step).flatMap((c) => c.ran);
/** Each step that ran a file, with the files, over all of `n` shards. */
const over = (root: string, n: number, held: string[] = []): JobRun[] => {
  const { runJob } = browserJobs({ root });
  return Array.from({ length: n }, (_, k) => runJob({ shard: `${k + 1}/${n}`, event: 'merge_group', held, results: PASS }));
};

describe('the browser split deals each listed file to one shard and takes it out of every Test', () => {
  it('file k of the sorted list goes to shard ((k - 1) mod n) + 1; a shard that is dealt none runs neither new step', () => {
    // Written out of order: the deal sorts.
    const root = tree([...LIST].reverse());
    const three = over(root, 3);
    expect(three.map((r) => ran(r.calls, 'Timing'))).toEqual([[T1], [T2], []]);
    expect(three.map((r) => [r.outcomes.Timing, r.outcomes[JUDGE]])).toEqual([['success', 'success'], ['success', 'success'], ['skipped', 'skipped']]);
    const one = over(root, 1);
    expect(one.map((r) => ran(r.calls, 'Timing'))).toEqual([[T1, T2]]);
    for (const jobs of [three, one]) {
      expect(jobs.map((r) => r.red)).toEqual(jobs.map(() => false));
      expect(jobs.flatMap((r) => ran(r.calls, 'Test')).sort(), 'no Test has a listed file').toEqual([A, B, C, D, E]);
      for (const { calls } of jobs) expect(calls.filter((c) => c.step === 'Test').map((c) => c.opts['--exclude']?.sort()), 'every shard leaves out the whole list').toEqual([[T1, T2]]);
    }
  }, TEST_MS);

  it('a listed file that is quarantined runs in the Quarantined step only, once, and may fail there; the deal passes over it', () => {
    const root = tree(LIST);
    const jobs = over(root, 2, [A, T1]);
    expect(jobs.map((r) => ran(r.calls, 'Timing')), 'T2 is the first file dealt').toEqual([[T2], []]);
    expect(jobs.flatMap((r) => ran(r.calls, 'Quarantined files')).sort()).toEqual([A, T1]);
    expect(jobs.flatMap((r) => ran(r.calls, 'Test')).sort()).toEqual([B, C, D, E]);
    // That step passes vitest `--shard`, so a list dealt before it would be cut twice.
    for (const { calls } of jobs) expect(calls.filter((c) => c.step === 'Quarantined files').map((c) => c.named)).toEqual([[A, T1]]);
    const failing = browserJobs({ root }).runJob({ shard: '1/1', event: 'merge_group', held: [T1], results: { ...PASS, [T1]: [{ state: 'failed' }] } });
    expect([failing.red, failing.calls.filter((c) => c.ran.includes(T1)).map((c) => c.step)]).toEqual([false, ['Quarantined files']]);
  }, TEST_MS);

  it('splitFound refuses a shard that is not i/n, with a file to deal or none', () => {
    for (const shard of ['', '0/2', '3/2', '1', '/']) {
      for (const timing of [[T1], []]) expect(() => splitFound({ held: [], timing, shard }), shard).toThrow(/i\/n/);
    }
  });
});

describe('with no browser list every browser job is as it was', () => {
  it('each shard runs Test alone over its share, leaves nothing out, and runs neither new step', () => {
    const jobs = over(tree(), 3);
    expect(jobs.map((r) => r.calls.map((c) => c.step))).toEqual([['Test'], ['Test'], ['Test']]);
    expect(jobs.flatMap((r) => ran(r.calls, 'Test')).sort()).toEqual(FILES);
    for (const { calls, outcomes, red } of jobs) {
      expect(Object.keys(calls[0]?.opts ?? {}).sort()).toEqual(['--config', '--reporter', '--shard']);
      expect([outcomes.Timing, outcomes[JUDGE], red]).toEqual(['skipped', 'skipped', false]);
    }
  }, TEST_MS);

  it('a quarantined file is left out of every Test and handed whole to every Quarantined step, as before', () => {
    for (const { calls } of over(tree(), 2, [B, D])) {
      expect(calls.map((c) => [c.step, c.named, c.opts['--exclude']])).toEqual([['Test', [], [B, D]], ['Quarantined files', [B, D], undefined]]);
    }
  }, TEST_MS);
});

describe('a browser list that is there and cannot be used is red, never read as none', () => {
  const one = (file: string, cases: unknown = [{ pattern: 'x' }]): string => JSON.stringify([{ file, cases }]);
  const broken: Array<[string, string]> = [
    ['cut short', '[{'], ['empty', ''], ['not an array', '{}'], ['null', 'null'],
    ['an entry with no case', one(`pwa/${T1}`, [])],
    ['a case with no pattern', one(`pwa/${T1}`, [{}])],
    ['a pattern that is no expression', one(`pwa/${T1}`, [{ pattern: '(' }])],
    ['a file listed twice', JSON.stringify([entry(T1), entry(T1)])],
    ['a server test', one('server/test/x.test.ts')],
    ['a pwa test outside browser/', one('pwa/test/x.test.ts')],
    ['a file under browser/ that is no browser test', one('pwa/browser/harness.ts')],
  ];

  /** The job over a list it must refuse: red at the split, and nothing after it ran. */
  function refused(root: string): void {
    const { red, calls, outcomes } = browserJobs({ root }).runJob({ shard: '3/3', event: 'pull_request', results: PASS });
    expect([red, calls]).toEqual([true, []]);
    expect(outcomes).toMatchObject({ 'Quarantine list': 'failure', Test: 'skipped', Timing: 'skipped', [JUDGE]: 'skipped' });
  }

  it.each(broken)('%s', (_what, text) => {
    // On a shard that would be dealt nothing, so it is the list that reds it and not a file.
    refused(tree(text));
    const root = tree(text);
    const r = spawnSync(process.execPath, ['.github/ci/retry.mjs', 'quarantine', '--package', 'browser', '--shard', '1/1'], { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH ?? '' } });
    expect([r.status, r.stdout]).toEqual([1, '']);
    expect(r.stderr).toContain(`the timing list ${path.join(root, TIMING_LISTS.browser.list)}`);
  }, TEST_MS);

  it('a directory, or a link to nothing, in its place', () => {
    const [dir, link] = [tree(), tree()];
    mkdirSync(path.join(dir, TIMING_LISTS.browser.list));
    symlinkSync('gone.json', path.join(link, TIMING_LISTS.browser.list));
    for (const root of [dir, link]) refused(root);
  }, TEST_MS);

  it('the same rules take a .ts and a .tsx browser file, and each list names its own package\'s files only', () => {
    expect(timingListProblems(LIST, 'browser')).toEqual([]);
    expect(timingListProblems(LIST, 'server')).toHaveLength(2);
  });
});

describe('each package reads its own list', () => {
  it('a browser list changes no pwa or server split, and a server list no browser one', () => {
    const root = tree(LIST);
    mkdirSync(path.join(root, 'server/test'), { recursive: true });
    const split = (pkg: string, ...more: string[]): string[] => spawnSync(process.execPath, ['.github/ci/retry.mjs', 'quarantine', '--package', pkg, ...more],
      { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH ?? '' } }).stdout.split('\n').filter(Boolean);
    const none = ['files=', 'timing=', 'exclude='];
    expect(split('pwa')).toEqual(none);
    // The server split is handed the same words as the browser list's, and still takes none of them out.
    expect(split('server', '--files', T1, '--run-out', path.join(root, 'out'))).toEqual(none);
    expect(readFileSync(path.join(root, 'out'), 'utf8')).toBe(`${T1}\n`);
    const own = split('browser', '--shard', '1/1');
    expect(own).toEqual(['files=', `timing=${T1} ${T2}`, `exclude=--exclude ${T1} --exclude ${T2}`]);
    writeFileSync(path.join(root, TIMING_LISTS.server.list), JSON.stringify([{ file: 'server/test/x.test.ts', cases: [{ pattern: 'x' }] }]));
    expect(split('browser', '--shard', '1/1')).toEqual(own);
  });
});

describe('the browser job is judged on its listed files', () => {
  it('is green when each passed with its named case, and red when one failed, was skipped or did not run, on a pull request and in the queue', () => {
    const { runJob } = browserJobs({ root: tree(LIST) });
    const run = (event: 'merge_group' | 'pull_request', second: Attempt[], unrun?: string): JobRun =>
      runJob({ shard: '1/1', event, results: { ...PASS, [T2]: second }, unrun });
    const reds: Array<[string, Attempt[]]> = [
      ['failed, though its named case passed and a second attempt would pass', [{ state: 'failed', cases: { [CASE]: 'passed', [OTHER]: 'failed' } }, passing]],
      ['its named case was skipped', [{ state: 'passed', cases: { [CASE]: 'skipped', [OTHER]: 'passed' } }]],
      ['no case has the name', [{ state: 'passed', cases: { [OTHER]: 'passed' } }]],
      ['skipped whole', [{ state: 'skipped', cases: { [CASE]: 'skipped', [OTHER]: 'skipped' } }]],
      ['no result', [{ state: 'none' }]],
    ];
    for (const event of ['merge_group', 'pull_request'] as const) {
      expect(run(event, [passing]), event).toMatchObject({ red: false, outcomes: { Timing: 'success', [JUDGE]: 'success' } });
      for (const [what, attempts] of reds) {
        const { red, calls, outcomes } = run(event, attempts);
        expect([red, outcomes[JUDGE]], `${event}: ${what}`).toEqual([true, 'failure']);
        expect(calls.filter((c) => c.ran.includes(T2)).map((c) => c.step), `${event}: ${what}: it ran once`).toEqual(['Timing']);
      }
      expect(run(event, [passing], 'Timing'), `${event}: the Timing step did not run`).toMatchObject({ red: true, outcomes: { [JUDGE]: 'failure' } });
    }
  }, TEST_MS);

  it('an ordinary failure hides no timing file, retried or not, and a retry that passes clears no timing file', () => {
    const { runJob } = browserJobs({ root: tree(LIST) });
    const down: Attempt = { state: 'failed' };
    const up: Attempt = { state: 'passed' };
    for (const event of ['pull_request', 'merge_group'] as const) {
      const r = runJob({ shard: '1/1', event, results: { ...PASS, [A]: [down] } });
      expect(r, event).toMatchObject({ red: true, outcomes: { Timing: 'success', [JUDGE]: 'success', 'Judge the retry': event === 'merge_group' ? 'failure' : 'skipped' } });
      expect(ran(r.calls, 'Timing'), event).toEqual([T1, T2]);
    }
    const cleared = runJob({ shard: '1/1', event: 'merge_group', results: { ...PASS, [A]: [down, up] } });
    expect([cleared.red, cleared.calls.map((c) => c.step)]).toEqual([false, ['Test', 'Retry failed files once', 'Timing']]);
    const both = runJob({ shard: '1/1', event: 'merge_group', results: { ...PASS, [A]: [down, up], [T1]: [down, passing] } });
    expect(both).toMatchObject({ red: true, outcomes: { 'Judge the retry': 'success', Timing: 'failure', [JUDGE]: 'failure' } });
  }, TEST_MS);

  it('the judge answers on every shard that was dealt a file, after a retry that passed, and beside a quarantined file', () => {
    const { runJob } = browserJobs({ root: tree(LIST) });
    // The runner exits 0 on a skipped case, so only the judge can red these.
    const skipped: Attempt = { state: 'passed', cases: { [CASE]: 'skipped', [OTHER]: 'passed' } };
    const judged = (r: JobRun): unknown[] => [r.red, r.outcomes.Timing, r.outcomes[JUDGE]];
    for (const [shard, file] of [['1/2', T1], ['2/2', T2]] as const) {
      expect(judged(runJob({ shard, event: 'merge_group', results: { ...PASS, [file]: [skipped] } })), `shard ${shard}`).toEqual([true, 'success', 'failure']);
    }
    const retried = runJob({ shard: '1/1', event: 'merge_group', results: { ...PASS, [A]: [{ state: 'failed' }, { state: 'passed' }], [T1]: [skipped] } });
    expect([retried.outcomes['Judge the retry'], ...judged(retried)], 'after a retried file').toEqual(['success', true, 'success', 'failure']);
    for (const state of ['passed', 'failed'] as const) {
      const beside = runJob({ shard: '1/1', event: 'merge_group', held: [A], results: { ...PASS, [A]: [{ state }], [T1]: [skipped] } });
      expect(judged(beside), `beside a quarantined file that ${state}`).toEqual([true, 'success', 'failure']);
    }
  }, TEST_MS);

  it('the retry plan names no listed file and its failure stays red; an ordinary file is retried, a quarantined one is not', () => {
    const { planRetry } = browserJobs({ root: tree(LIST) });
    expect(planRetry({ event: 'merge_group', failed: [T1] })).toEqual({ red: true, verdict: 'red', retry: [] });
    expect(planRetry({ event: 'merge_group', failed: [A] })).toEqual({ red: false, verdict: 'retry', retry: [A] });
    expect(planRetry({ event: 'merge_group', failed: [T1], held: [T1] })).toEqual({ red: false, verdict: 'green', retry: [] });
  }, TEST_MS);
});

describe('ci.yml: the browser job\'s two timing steps', () => {
  const named = (name: string): (typeof browserSteps)[number] => browserSteps.find((s) => s.name === name)!;

  it('stand after the retry\'s judge and before the quarantined files, under Test\'s own conditions, and may not fail softly', () => {
    const names = browserSteps.map((s) => s.name ?? '');
    const from = names.indexOf('Judge the retry');
    expect(names.slice(from, from + 4)).toEqual(['Judge the retry', 'Timing', JUDGE, 'Quarantined files']);
    for (const name of ['Timing', JUDGE]) {
      const s = named(name);
      expect(conditionOf(s), name).toEqual([...conditionOf(named('Test')), "steps.quarantine.outputs.timing != ''", '!cancelled()']);
      // No soft failure, no shell of its own, and no limit but the job's.
      expect(Object.keys(s).sort(), name).toEqual(['env', 'if', 'name', 'run', 'working-directory']);
      expect(s.env, name).toEqual({ TIMING: '${{ steps.quarantine.outputs.timing }}' });
      expect(s.run, `${name}: nothing swallows its exit`).not.toMatch(/\|\||; *true|\btimeout\b|\bset \+e\b/);
    }
  });

  it('Timing runs the split\'s files in one call of the test runner: one worker, no file parallelism, no --shard, no retry', () => {
    const { calls } = browserJobs({ root: tree(LIST) }).runJob({ shard: '1/1', event: 'merge_group', results: PASS });
    const timing = calls.filter((c) => c.step === 'Timing');
    expect(timing.map((c) => c.named)).toEqual([[T1, T2]]);
    expect(timing[0]?.opts).toEqual({
      '--config': ['vitest.browser.config.ts'], '--maxWorkers': ['1'], '--no-file-parallelism': [],
      '--reporter': ['default', '../.github/ci/file-times-reporter.mjs'],
    });
  }, TEST_MS);
});
