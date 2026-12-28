// Runs ci.yml's browser job (`browser-pwa`) as it is written: its own steps, conditions, commands and env, from the
// quarantine split on, with the real split, sharder, reporter, retry plan and judge (issues #3589 and #4660;
// docs/superpowers/specs/2026-12-23-ci-browser-timing-design.md). No Chrome starts. Only vitest is a stand-in: it works
// out which files it was given, shards them with the browser config's own `balancedShard`, which it loads from
// pwa/browser/slowFirst.ts in its own process, and hands the real reporter the results the caller names.
//
// A red job is an ANSWER here, and a caller may expect one. So nothing else may look like it: a child that cannot
// start, times out or dies by a signal THROWS, naming the step and what it wrote. So does anything this runner does not
// model: a condition or a step key on any step, and on a step that is due also a value, a vitest option, an action, or a
// variable GitHub sets and this runner does not. Only a command that ran and said no reds a step.
//
// Not modelled, and silent: the steps before the split. So the queue's docs-only skip (the queue-reach step) never
// happens here, and a pull request's skip is the caller's to give (`reach`).
//
// Every child goes through `spawnSyncGroup` with a time limit. A synchronous spawn blocks vitest's own timer, so the
// children of one `browserJobs()` also share `JOBS_MS`, which is under `TEST_MS`, the limit of a test that uses it.
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { spawnSyncGroup } from './spawnGroup.js';
import { platformDeadline } from './timeScale.js';

/** One step's limit. Measured in the same three runs: the slowest step took 0.45 s, the slowest whole job 0.74 s. */
export const STEP_MS = platformDeadline(20_000);
/** The limit of all the children one `browserJobs()` starts. */
export const JOBS_MS = platformDeadline(100_000);
/** The limit of a test that uses it. With one `browserJobs()` call, a hung child ends before this, so its own message is
 *  what shows. Each further call has a `JOBS_MS` of its own, so a test that makes several leans on the step's limit. */
export const TEST_MS = platformDeadline(120_000);

export type Step = { name?: string; id?: string; if?: string | boolean; env?: Record<string, string>; run?: string; uses?: string;
  with?: Record<string, unknown>; 'working-directory'?: string; 'continue-on-error'?: boolean | string; 'timeout-minutes'?: number };
/** What a file reports on one run: `none` is no result at all. `cases` are its cases by full name. */
export type Attempt = { state: 'passed' | 'failed' | 'skipped' | 'none'; cases?: Record<string, 'passed' | 'failed' | 'skipped'> };
/** One vitest call: its step, the files it named, every option with its values, and the files it ran. */
export type Call = { step: string; named: string[]; opts: Record<string, string[]>; ran: string[] };
export type JobRun = { red: boolean; calls: Call[]; outcomes: Record<string, string> };
export type JobInput = {
  /** `n/total`, for any total. */
  shard: string;
  event: 'pull_request' | 'merge_group' | 'push' | 'schedule' | 'workflow_dispatch';
  /** The reach step's `skip` output: `true` when the change cannot reach the browser tests. */
  reach?: string;
  /** The quarantined files, package-relative (`browser/…`), as every file here is. */
  held?: string[];
  /** Results by file, one per run of it; the last repeats. A file with none passes. */
  results?: Record<string, Attempt[]>;
  /** A step to leave out, by name. */
  unrun?: string;
};

const REPO = path.resolve(__dirname, '../..');
/** The day the retry script is told it is, and an entry in force on it. Long past, so a call that read the real day
 *  would find the entry expired, and a case that quarantines a file would fail. */
const TODAY = '2020-01-02';
const entry = (file: string) => ({ file: `pwa/${file}`, issue: '#3589', added: '2020-01-01', expires: '2020-01-08', reason: 'x' });

/** A tracked file's text, by its path from the repository's root; null when there is no such file. */
export function repoText(file: string): string | null {
  const at = path.join(REPO, file);
  return existsSync(at) ? readFileSync(at, 'utf8') : null;
}

type Job = { 'continue-on-error'?: unknown; defaults?: unknown; strategy: { matrix: { shard: number[]; total: number[] } }; steps: Step[] };
const jobOf = (root: string): Job =>
  (parse(readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8')) as { jobs: { 'browser-pwa': Job } }).jobs['browser-pwa'];
const ownJob = jobOf(REPO);
/** The browser job's steps, all of them, and its matrix. */
export const browserSteps: readonly Step[] = ownJob.steps;
export const browserMatrix = ownJob.strategy.matrix;

/** Every browser test file under `root`, as vitest.browser.config.ts includes them. */
export function browserTests(root = REPO): string[] {
  return readdirSync(path.join(root, 'pwa/browser'), { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.browser\.test\.tsx?$/.test(f)).map((f) => `browser/${f}`).sort();
}

/** The browser timing list as it stands in the tree; null while there is none. */
export function timingList(): { file: string; cases: { pattern: string }[] }[] | null {
  const text = repoText('pwa/browser/timing-files.json');
  return text === null ? null : JSON.parse(text) as { file: string; cases: { pattern: string }[] }[];
}

/** The Runs & claims file and the names of its two timing cases. */
const timingCase = (width: number): string => `the Runs & claims tab with 200 runs at ${width}px > mounts, opens Finished and draws each Show more inside its budget, with no long task`;
export const runsTab = { file: 'browser/programme-runs-tab.browser.test.ts', wide: timingCase(1280), narrow: timingCase(390) };
/** What a file reports when the caller names no result: it passes. The Runs & claims file also names its timing cases,
 *  because the judge of a listed file asks for them. A second listed file needs its cases here too. */
const PASSED: Record<string, Attempt[]> = {
  [runsTab.file]: [{ state: 'passed', cases: { [runsTab.wide]: 'passed', [runsTab.narrow]: 'passed' } }],
};

const nameOf = (step: Step): string => step.name ?? step.id ?? step.uses ?? '(a step with no name)';
/** A step's condition as its `&&` terms, without the `${{ }}` wrapper; empty when it has none. */
export function conditionOf(step: Step | undefined): string[] {
  const text = String(step?.if ?? '').trim();
  return text === '' ? [] : (/^\$\{\{([^]*)\}\}$/.exec(text)?.[1] ?? text).split('&&').map((t) => t.trim());
}

type Read = (name: string) => string;
/** One term of a condition, or null for one this runner does not read. */
function termOf(term: string): ((read: Read) => boolean) | null {
  const among = /^contains\(fromJSON\('([^']*)'\), ([\w.-]+)\)$/.exec(term);
  if (among) return (read) => (JSON.parse(among[1] ?? '') as string[]).includes(read(among[2] ?? ''));
  const is = /^([\w.-]+) (==|!=) '([^']*)'$/.exec(term);
  return is && ((read) => (read(is[1] ?? '') === is[3]) === (is[2] === '=='));
}

const KEYS = ['name', 'id', 'if', 'env', 'run', 'uses', 'with', 'working-directory', 'continue-on-error', 'timeout-minutes'];
/** A step this runner can run as GitHub would; anything else in it throws. Every step is read, due or not. */
function readStep(step: Step): { step: Step; name: string; due: (read: Read, red: boolean) => boolean; mayFail: boolean } {
  const name = nameOf(step);
  const odd = Object.keys(step).filter((k) => !KEYS.includes(k));
  if (odd.length > 0) throw new Error(`step "${name}": this runner does not model ${odd.join(', ')}`);
  const mayFail = step['continue-on-error'] ?? false;
  if (typeof mayFail !== 'boolean') throw new Error(`step "${name}": this runner cannot read continue-on-error: ${mayFail}`);
  const terms = conditionOf(step);
  const always = terms.includes('!cancelled()');
  const tests = terms.filter((t) => t !== '!cancelled()').map((t) => {
    const test = termOf(t);
    if (test === null) throw new Error(`step "${name}": this runner cannot read the condition: ${t}`);
    return test;
  });
  return { step, name, mayFail, due: (read, red) => tests.every((t) => t(read)) && (always || !red) };
}

/** Throws when a due step needs what GitHub would give it and this runner does not: any action but the upload, which is
 *  taken to succeed and runs nothing here, or a `GITHUB_*` name or `CI` in its command (comment lines aside). */
function refuseUnmodelled({ run, uses, env = {} }: Step, name: string): void {
  if (run === undefined && !uses?.startsWith('actions/upload-artifact@')) throw new Error(`step "${name}": this runner does not model ${uses ?? 'a step that runs nothing'}`);
  const unset = (run?.replace(/^\s*#.*$/gm, '').match(/\b(?:GITHUB_\w+|CI)\b/g) ?? []).filter((n) => n !== 'GITHUB_OUTPUT' && !(n in env));
  if (unset.length > 0) throw new Error(`step "${name}": its command uses ${unset.join(', ')}, which this runner does not set`);
}

/** The stand-in for vitest. It models the options below and refuses any other, and it needs `--config`, without which
 *  the real one would find no browser file. An attempt's number is how often the file ran before. */
const STAND_IN = `
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const at = (name) => path.join(process.env.SIM, name);
const { suite, results } = JSON.parse(readFileSync(at('sim.json'), 'utf8'));
const calls = JSON.parse(readFileSync(at('calls.json'), 'utf8'));
const valued = ['--config', '--exclude', '--shard', '--maxWorkers', '--reporter'];
const flags = ['--no-file-parallelism', '--passWithNoTests'];
const [command, ...args] = process.argv.slice(2);
if (command !== 'run') throw new Error('not modelled: vitest ' + command);
const opts = {};
const named = [];
while (args.length > 0) {
  const arg = args.shift();
  const [, key, value] = /^(--[^=]+)=([^]*)$/.exec(arg) ?? [null, arg];
  if (!key.startsWith('-')) named.push(key);
  else if (flags.includes(key) && value === undefined) opts[key] = [];
  else if (valued.includes(key) && (value ?? args[0]) !== undefined) (opts[key] ??= []).push(value ?? args.shift());
  else throw new Error('not modelled: the vitest option ' + arg);
}
const config = opts['--config'] ?? [];
if (config.join() !== 'vitest.browser.config.ts') throw new Error('not modelled: --config ' + (config.join() || 'missing'));
const found = suite.filter((f) => !(opts['--exclude'] ?? []).includes(f) && (named.length === 0 || named.some((n) => f.includes(n))));
const load = (file) => import(pathToFileURL(path.resolve(file)).href);
const [index, count] = (opts['--shard']?.at(-1) ?? '1/1').split('/').map(Number);
const ran = count === 1 ? found : (await load('browser/slowFirst.ts')).balancedShard(found, index, count, (f) => f);
const reporters = await Promise.all((opts['--reporter'] ?? []).filter((r) => r !== 'default').map(async (r) => new (await load(r)).default()));
let failed = ran.length === 0 && !('--passWithNoTests' in opts);
for (const f of ran) {
  const attempts = results[f] ?? [{ state: 'passed' }];
  const { state, cases } = attempts[Math.min(calls.filter((c) => c.ran.includes(f)).length, attempts.length - 1)];
  if (state === 'none') continue;
  failed ||= state === 'failed';
  for (const r of reporters) r.onTestModuleEnd({
    moduleId: path.resolve(f), state: () => state,
    children: { allTests: () => Object.entries(cases ?? {}).map(([fullName, s]) => ({ fullName, result: () => ({ state: s }) })) },
    diagnostic: () => ({ environmentSetupDuration: 0, prepareDuration: 0, setupDuration: 0, collectDuration: 0, duration: 1 }),
  });
}
for (const r of reporters) r.onTestRunEnd();
writeFileSync(at('calls.json'), JSON.stringify([...calls, { step: process.env.STEP, named, opts, ran }]));
process.exitCode = failed ? 1 : 0;
`;

/** The runner for one test. `steps` (as given, else the browser job's from the split on), `root` (a tree with its own
 *  ci.yml, scripts and browser files) and the limits are for the runner's own tests. */
export function browserJobs({ steps, root = REPO, stepMs = STEP_MS, jobsMs = JOBS_MS }:
  { steps?: Step[]; root?: string; stepMs?: number; jobsMs?: number } = {}):
  { runJob: (o: JobInput) => JobRun; planRetry: (o: { event: string; failed: string[]; held?: string[] }) => { red: boolean; verdict: string; retry: string[] } } {
  const job = root === REPO ? ownJob : jobOf(root);
  const first = job.steps.findIndex((s) => s.run?.includes('retry.mjs quarantine '));
  if (first < 0) throw new Error('the browser job has no step that runs retry.mjs quarantine');
  for (const key of ['continue-on-error', 'defaults'] as const) {
    if (job[key] !== undefined) throw new Error(`the browser job: this runner does not model ${key}`);
  }
  const read = (steps ?? job.steps.slice(first)).map(readStep);
  const suite = browserTests(root);
  const known = (files: string[]): void => {
    const odd = files.filter((f) => !suite.includes(f));
    if (odd.length > 0) throw new Error(`no such browser test file: ${odd.join(', ')}`);
  };
  const end = Date.now() + jobsMs;

  /** Runs one step's command in `sim`, which is its home too, never the real one. Returns its exit status, its outputs
   *  and what it wrote; throws unless it ran to its own end. */
  const spawn = (name: string, sim: string, script: string, env: Record<string, string>, cwd: string): { ok: boolean; outputs: Map<string, string>; wrote: string } => {
    const timeout = Math.min(stepMs, end - Date.now());
    if (timeout <= 0) throw new Error(`step "${name}" did not start: this test's jobs used up their ${jobsMs} ms`);
    const out = path.join(sim, 'output');
    writeFileSync(out, '');
    const { PATH = '', TMPDIR = tmpdir() } = process.env;
    const r = spawnSyncGroup('bash', ['-e', '-c', script], { cwd: path.join(root, cwd), encoding: 'utf8', timeout, killSignal: 'SIGKILL',
      env: { PATH, HOME: sim, TMPDIR, ...env, SIM: sim, STEP: name, RUNNER_TEMP: sim, GITHUB_OUTPUT: out } });
    // A shell's own words for a command that could not start (126, 127) or died by a signal (128 and up) are no answer either.
    const why = r.error ? `${r.error.message} (limit ${timeout} ms)` : r.signal ? `killed by ${r.signal}`
      : r.status === null ? 'no exit status' : r.status >= 126 ? `the shell exited ${r.status}` : null;
    if (why !== null) throw new Error(`step "${name}" did not run to its end: ${why}\n${r.stdout ?? ''}${r.stderr ?? ''}`);
    const outputs = new Map(readFileSync(out, 'utf8').split('\n').filter(Boolean).map((line): [string, string] => {
      const m = /^([\w-]+)=(.*)$/.exec(line);
      if (!m) throw new Error(`step "${name}": this runner cannot read the output line: ${line}`);
      return [m[1] ?? '', m[2] ?? ''];
    }));
    // The stand-in records a call as its last act, so one that started and recorded none broke, and is no red run.
    const count = (file: string): string => (existsSync(path.join(sim, file)) ? readFileSync(path.join(sim, file), 'utf8') : '');
    const started = count('started').length;
    const recorded = (JSON.parse(count('calls.json') || '[]') as Call[]).length;
    if (started !== recorded) throw new Error(`step "${name}": the stand-in for vitest broke\n${r.stdout}${r.stderr}`);
    return { ok: r.status === 0, outputs, wrote: `${r.stdout}${r.stderr}` };
  };
  /** A fresh directory for one job or one command, with its own quarantine list, removed afterwards. */
  const inSim = <T>(held: string[], run: (sim: string) => T): T => {
    known(held);
    const sim = mkdtempSync(path.join(tmpdir(), 'ccrc-browser-job-'));
    try {
      writeFileSync(path.join(sim, 'held.json'), JSON.stringify(held.map(entry)));
      return run(sim);
    } finally {
      rmSync(sim, { recursive: true, force: true });
    }
  };
  /** Every call of the retry script gets the fixed day and the sim's list, never the real ones. */
  const dated = (script: string, sim: string): string => script.replace(/retry\.mjs ([\w-]+)/g, `retry.mjs $1 --today ${TODAY} --quarantine '${path.join(sim, 'held.json')}'`);

  /** The browser job, once. */
  const runJob = (o: JobInput): JobRun => inSim(o.held ?? [], (sim) => {
    known(Object.keys(o.results ?? {}));
    if (o.unrun !== undefined && !read.some((s) => s.name === o.unrun)) throw new Error(`no step to leave out: ${o.unrun}`);
    writeFileSync(path.join(sim, 'calls.json'), '[]');
    writeFileSync(path.join(sim, 'sim.json'), JSON.stringify({ suite, results: { ...PASSED, ...o.results } }));
    writeFileSync(path.join(sim, 'vitest.mjs'), STAND_IN);
    writeFileSync(path.join(sim, 'vitest'), 'printf x >> "$SIM/started"\nexec node --experimental-strip-types --no-warnings "$SIM/vitest.mjs" "$@"\n');
    const [shard = '', total = ''] = o.shard.split('/');
    const values = new Map([['env.CCRC_LEG', 'run'], ['github.event_name', o.event], ['matrix.shard', shard], ['matrix.total', total],
      ['runner.temp', sim], ['steps.reach.outputs.skip', o.reach ?? '']]);
    const value: Read = (name) => {
      const v = values.get(name) ?? (/^steps\.[\w-]+\.(outcome|conclusion|outputs\.[\w-]+)$/.test(name) ? '' : undefined);
      if (v === undefined) throw new Error(`this runner does not know the value of ${name}`);
      return v;
    };
    const fill = (text: string): string => text.replace(/\$\{\{\s*(.*?)\s*\}\}/g, (_, name: string) => value(name));
    let red = false;
    const outcomes: Record<string, string> = {};
    for (const { step, name, due, mayFail } of read) {
      let outcome = due(value, red) && name !== o.unrun ? 'success' : 'skipped';
      if (outcome === 'success') refuseUnmodelled(step, name);
      if (outcome === 'success' && step.run !== undefined) {
        const script = dated(fill(step.run), sim).replaceAll('./node_modules/.bin/vitest', `bash '${path.join(sim, 'vitest')}'`);
        const env = Object.fromEntries(Object.entries(step.env ?? {}).map(([k, v]) => [k, fill(String(v))]));
        const { ok, outputs } = spawn(name, sim, script, { CCRC_LEG: 'run', ...env }, step['working-directory'] ?? '.');
        for (const [k, v] of outputs) values.set(`steps.${step.id ?? ''}.outputs.${k}`, v);
        outcome = ok ? 'success' : 'failure';
        red ||= !ok && !mayFail;
      }
      outcomes[name] = outcome;
      values.set(`steps.${step.id ?? ''}.outcome`, outcome);
      values.set(`steps.${step.id ?? ''}.conclusion`, outcome === 'failure' && mayFail ? 'success' : outcome);
    }
    return { red, outcomes, calls: JSON.parse(readFileSync(path.join(sim, 'calls.json'), 'utf8')) as Call[] };
  });

  /** One `retry.mjs plan` over the whole suite, in which exactly `failed` failed. A plan that broke exits 1 as a red one
   *  does, but every plan that answers writes a verdict, so one without it throws. */
  const planRetry = (o: { event: string; failed: string[]; held?: string[] }): { red: boolean; verdict: string; retry: string[] } => inSim(o.held ?? [], (sim) => {
    known(o.failed);
    const results = path.join(sim, 'times.json');
    writeFileSync(results, JSON.stringify({ testResults: suite.map((f) => ({ name: path.join(root, 'pwa', f), state: o.failed.includes(f) ? 'fail' : 'pass' })) }));
    const script = `node ../.github/ci/retry.mjs plan --package browser --event '${o.event}' --exit ${o.failed.length > 0 ? 1 : 0} --results '${results}'`;
    const { ok, outputs, wrote } = spawn('retry.mjs plan', sim, dated(script, sim), {}, 'pwa');
    const verdict = outputs.get('verdict');
    if (verdict === undefined) throw new Error(`retry.mjs plan wrote no verdict, so it broke\n${wrote}`);
    return { red: !ok, verdict, retry: (outputs.get('retry') ?? '').split(' ').filter(Boolean) };
  });

  return { runJob, planRetry };
}
