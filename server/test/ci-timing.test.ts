// Timing checks run alone (issue #3589; docs/superpowers/specs/2026-12-23-ci-timing-isolation-design.md): the guards of
// the mechanism, against fixture lists. `timing-isolation.test.ts` states the outcome over the real list; this file holds
// the wiring between ci.yml and the scripts it calls, which no scenario can see. ci-timing-controls.test.ts pins what
// happens with no list.
//
// Most cases RUN a server shard: `runShard` takes ci.yml's own `server-shard` steps, evaluates their `if:` and `env:`
// and hands each script to bash in a fixture tree that holds a copy of `.github/ci`. Only the test runner is a stand-in:
// it runs the files `CCRC_TEST_LIST` names, partitions them under `--shard` as vitest does, refusing more shards than
// files unless `--passWithNoTests` is there, and drives the reporter the step names, so a report exists only where the
// step asks for one.
import { describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { planShards, toMatrix } from '../../.github/ci/shards.mjs';
import { judgeTiming, readTimingList, soloFiles, splitShard, timingListProblems, TIMING_LIST } from '../../.github/ci/timing.mjs';
import type { TimingEntry } from '../../.github/ci/timing.mjs';
import { mkTmp } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SERVER = path.join(REPO, 'server');
const CI_YML = readFileSync(path.join(REPO, '.github', 'workflows', 'ci.yml'), 'utf8');
/** The text less its comment lines. */
const code = (text: string): string => text.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');

// ── ci.yml, read as the runner reads it ──────────────────────────────────────

interface Step { name: string; id: string; when: string; cwd: string; soft: boolean; env: Array<[string, string]>; script: string | null; text: string }

/** A job's text, comments aside. */
function job(id: string): string {
  const found = code(CI_YML).split(/^(?= {2}[A-Za-z][\w-]*:$)/m).filter((b) => b.startsWith(`  ${id}:\n`));
  expect(found, `ci.yml job ${id}`).toHaveLength(1);
  return found[0]!;
}

function stepsOf(id: string): Step[] {
  return job(id).split(/^(?= {6}- )/m).slice(1).map((text) => {
    const key = (k: string): string => new RegExp(`^(?: {6}- | {8})${k}: (.*)$`, 'm').exec(text)?.[1] ?? '';
    const block = /^ {8}run: \|\n((?: {10}.*\n|\n)*)/m.exec(text)?.[1];
    const envText = /^ {8}env:\n((?: {10}.*\n)*)/m.exec(text)?.[1] ?? '';
    return {
      name: key('name') || key('uses'), id: key('id'), when: key('if'), cwd: key('working-directory'), soft: key('continue-on-error') === 'true', text,
      env: [...envText.matchAll(/^ {10}(\w+): (.*)$/gm)].map((m): [string, string] => [m[1]!, m[2]!.replace(/^(['"])(.*)\1$/, '$2')]),
      script: block !== undefined ? block.replace(/^ {10}/gm, '') : key('run') || null,
    };
  });
}

function stepNamed(id: string, name: string): Step {
  const found = stepsOf(id).filter((s) => s.name === name);
  expect(found, `ci.yml ${id} step ${name}`).toHaveLength(1);
  return found[0]!;
}

type Val = string | boolean | Val[];
type Ctx = Readonly<Record<string, string>>;

/** GitHub's value of an expression over the grammar these steps use. A path `ctx` does not hold reads as ''. A function
 *  or token outside the grammar throws, so an expression this cannot follow is red. */
function evaluate(expr: string, ctx: Ctx, failed = false): Val {
  const toks = expr.match(/'[^']*'|==|!=|&&|\|\||[!(),]|[A-Za-z_][\w.-]*|\S/g) ?? [];
  let i = 0;
  const truthy = (v: Val): boolean => (typeof v === 'string' ? v !== '' : Boolean(v));
  const take = (t: string): void => { if (toks[i++] !== t) throw new Error(`cannot read \`${expr}\``); };
  const call = (fn: string, a: Val[]): Val => {
    if (fn === 'cancelled') return false;
    if (fn === 'always') return true;
    if (fn === 'success') return !failed;
    if (fn === 'fromJSON') return JSON.parse(String(a[0])) as Val;
    if (fn === 'contains') return Array.isArray(a[0]) ? a[0].includes(a[1]!) : String(a[0]).includes(String(a[1]));
    if (fn === 'format') return String(a[0]).replace(/\{(\d)\}/g, (_m, n: string) => String(a[Number(n) + 1]));
    throw new Error(`cannot read \`${expr}\`: ${fn}()`);
  };
  const primary = (): Val => {
    const t = toks[i++] ?? '';
    if (t === '!') return !truthy(primary());
    if (t === '(') { const v = or(); take(')'); return v; }
    if (t.startsWith("'")) return t.slice(1, -1);
    if (!/^[A-Za-z_]/.test(t)) throw new Error(`cannot read \`${expr}\` at \`${t}\``);
    if (toks[i] !== '(') return ctx[t] ?? '';
    i += 1;
    const args: Val[] = [];
    while (toks[i] !== ')') { args.push(or()); if (toks[i] === ',') i += 1; else break; }
    take(')');
    return call(t, args);
  };
  const equal = (): Val => {
    const a = primary();
    if (toks[i] !== '==' && toks[i] !== '!=') return a;
    const same = toks[i++] === '==';
    return (String(a) === String(primary())) === same;
  };
  const and = (): Val => { let v = equal(); while (toks[i] === '&&') { i += 1; const r = equal(); v = truthy(v) ? r : v; } return v; };
  const or = (): Val => { let v = and(); while (toks[i] === '||') { i += 1; const r = and(); v = truthy(v) ? v : r; } return v; };
  const v = or();
  if (i !== toks.length) throw new Error(`cannot read \`${expr}\`: trailing \`${toks.slice(i).join(' ')}\``);
  return v;
}

/** Whether a step's `if:` runs it: with no status function in it, GitHub puts `success() &&` in front. */
function runs(when: string, ctx: Ctx, failed: boolean): boolean {
  const e = when.replace(/^\$\{\{\s*([\s\S]*?)\s*\}\}$/, '$1');
  if (!/\b(?:cancelled|always|success|failure)\(\)/.test(e) && failed) return false;
  const v = e === '' ? true : evaluate(e, ctx, failed);
  return typeof v === 'string' ? v !== '' : Boolean(v);
}

const fill = (value: string, ctx: Ctx): string => value.replace(/\$\{\{\s*([\s\S]*?)\s*\}\}/g, (_m, e: string) => String(evaluate(e, ctx)));

/** One script under the runner's default shell for a step that names none (`bash -e`). */
function bash(script: string, cwd: string, env: Record<string, string>): { status: number | null; stdout: string; stderr: string } {
  const file = path.join(mkTmp('ccrc-ci-timing-step-'), 'step.sh');
  writeFileSync(file, script);
  const r = spawnSyncGroup('bash', ['--noprofile', '--norc', '-e', file], { cwd, env, encoding: 'utf8', timeout: 60_000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

/** GITHUB_OUTPUT's and GITHUB_ENV's entries: `k=v`, or `k<<END`, the value, and `END`. */
const pairs = (file: string): Array<[string, string]> => [...readFileSync(file, 'utf8').matchAll(/^(\w+)(?:=(.*)|<<(\S+)\n([\s\S]*?)\n?\3)$/gm)]
  .map((m): [string, string] => [m[1]!, m[2] ?? m[4] ?? '']);

// ── the fixture tree and its stand-in runner ─────────────────────────────────

const T1 = 'test/fx-timing-one.test.ts';
const T2 = 'test/fx-timing-two.test.ts';
const BOTH = 'test/fx-timing-held.test.ts';
const A = 'test/fx-a.test.ts';
const B = 'test/fx-b.test.ts';
const C = 'test/fx-c.test.ts';
const HELD = 'test/fx-held.test.ts';
const CASE = 'a fixture > costs at most 1.15x';
const PERF_SKIP = { when: { env: 'CCRC_PERF', isNot: '1' }, reason: 'runs in the perf job only' };

const entry = (file: string, allowedSkip?: TimingEntry['cases'][number]['allowedSkip']): TimingEntry =>
  ({ file: `server/${file}`, cases: [{ pattern: '> costs at most 1\\.15x$', ...(allowedSkip ? { allowedSkip } : {}) }] });
const held = (file: string): Record<string, string> => ({ file: `server/${file}`, issue: '#1', added: '2026-12-14', expires: '2026-12-28', reason: 'a fixture' });

/** What a file does when the stand-in runs it: its state, its named case's, and `cut`, which kills the run before it reports. */
interface Behaviour { state?: 'passed' | 'failed' | 'skipped'; named?: 'passed' | 'failed' | 'skipped'; cut?: boolean }

const STANDIN = `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const argv = process.argv.slice(2);
const does = JSON.parse(readFileSync(process.env.STANDIN_FILES, 'utf8'));
let files = readFileSync(process.env.CCRC_TEST_LIST, 'utf8').split('\\n').filter(Boolean);
const shard = /^--shard=(\\d+)\\/(\\d+)$/.exec(argv.find((a) => a.startsWith('--shard')) ?? '');
if (shard) {
  const [i, n] = [Number(shard[1]), Number(shard[2])];
  if (n > files.length && !argv.includes('--passWithNoTests')) { console.error('--shard: ' + n + ' shards over ' + files.length + ' test files'); process.exit(1); }
  const start = (k) => k * Math.floor(files.length / n) + Math.min(k, files.length % n);
  files = [...files].sort().slice(start(i - 1), start(i));
}
const cut = files.findIndex((f) => does[f]?.cut);
appendFileSync(process.env.STANDIN_LOG, JSON.stringify({ step: process.env.STANDIN_STEP, argv, files, perf: process.env.CCRC_PERF ?? null }) + '\\n');
(async () => {
  const reporters = [];
  for (const a of argv) if (a.startsWith('--reporter=.')) reporters.push(new (await import(pathToFileURL(path.resolve(a.slice(11))).href)).default());
  for (const f of cut < 0 ? files : files.slice(0, cut)) {
    const d = does[f] ?? {};
    const tests = [{ fullName: ${JSON.stringify(CASE)}, result: () => ({ state: d.named ?? d.state ?? 'passed' }) }, { fullName: 'a fixture > another case', result: () => ({ state: d.state ?? 'passed' }) }];
    const zero = { environmentSetupDuration: 0, prepareDuration: 0, setupDuration: 0, collectDuration: 0 };
    for (const r of reporters) r.onTestModuleEnd({ moduleId: path.resolve(f), state: () => d.state ?? 'passed', diagnostic: () => ({ ...zero, duration: 77000 }), children: { allTests: () => tests } });
  }
  process.exit(cut >= 0 ? 137 : files.some((f) => does[f]?.state === 'failed') ? 1 : 0);
})();
`;

/** A tree with the real CI scripts, a quarantine list and, when given, a timing list (a string is written as it is). */
function tree({ timing, quarantine = [] }: { timing?: TimingEntry[] | string; quarantine?: Array<Record<string, string>> }): string {
  const root = mkTmp('ccrc-ci-timing-tree-');
  cpSync(path.join(REPO, '.github', 'ci'), path.join(root, '.github', 'ci'), { recursive: true });
  writeFileSync(path.join(root, '.github', 'ci', 'quarantine.json'), JSON.stringify(quarantine));
  mkdirSync(path.join(root, 'server', 'test'), { recursive: true });
  if (timing !== undefined) writeFileSync(path.join(root, TIMING_LIST), typeof timing === 'string' ? timing : JSON.stringify(timing));
  const bin = path.join(root, 'server', 'node_modules', '.bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(path.join(bin, 'vitest'), STANDIN);
  chmodSync(path.join(bin, 'vitest'), 0o755);
  return root;
}

interface ShardRun {
  /** Whether the job would be green. */
  ok: boolean;
  /** Step name -> its own outcome. */
  outcome: Record<string, string>;
  /** Step name -> the files its test runner ran. */
  ran: Record<string, string[]>;
  log: Array<{ step: string; argv: string[]; files: string[]; perf: string | null }>;
  /** CCRC_PERF as each `node … retry.mjs <command>` saw it; null when unset. */
  nodePerf: Record<string, string | null>;
  /** What the steps wrote to the job's environment. */
  jobEnv: Array<[string, string]>;
  stderr: Record<string, string>;
  temp: string;
}

/** Runs ci.yml's `server-shard` steps, in order, over `files` in `root`. */
function runShard(root: string, files: string[], opt: { shard?: string; day?: string; event?: string; does?: Record<string, Behaviour>; env?: Record<string, string> } = {}): ShardRun {
  const temp = mkTmp('ccrc-ci-timing-run-');
  const bin = path.join(temp, 'bin');
  mkdirSync(bin);
  const shims: Record<string, string> = {
    node: `[ "\${1##*/}" = retry.mjs ] && printf '%s=%s\\n' "$2" "\${CCRC_PERF-unset}" >> '${temp}/node.log'\nexec '${process.execPath}' "$@"`,
    timeout: 'shift 3\nexec "$@"',
  };
  for (const [name, body] of Object.entries(shims)) { writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`); chmodSync(path.join(bin, name), 0o755); }
  writeFileSync(path.join(temp, 'does.json'), JSON.stringify(opt.does ?? {}));
  for (const f of ['log', 'node.log', 'env']) writeFileSync(path.join(temp, f), '');
  const ctx: Record<string, string> = {
    'github.event_name': opt.event ?? 'merge_group', 'runner.temp': temp, 'needs.select.outputs.tests': 'full',
    'needs.select.outputs.day': opt.day ?? '2026-12-23', 'matrix.files': files.join(' '), 'matrix.vitest_shard': opt.shard ?? '',
    'matrix.shard': '1', 'matrix.total': '1', 'matrix.workers': '2',
  };
  const outcome: Record<string, string> = {};
  const stderr: Record<string, string> = {};
  let failed = false;
  for (const s of stepsOf('server-shard')) {
    if (s.script === null || s.name === 'queue group still live') continue;
    const id = s.id || s.name;
    if (!runs(s.when, ctx, failed)) { outcome[s.name] = 'skipped'; ctx[`steps.${id}.outcome`] = 'skipped'; continue; }
    const output = path.join(temp, `output-${id.replace(/\W/g, '-')}`);
    writeFileSync(output, '');
    const r = bash(fill(s.script, ctx), path.join(root, s.cwd), {
      PATH: `${bin}:${process.env.PATH ?? ''}`, HOME: temp, RUNNER_TEMP: temp, GITHUB_OUTPUT: output, GITHUB_ENV: path.join(temp, 'env'),
      ...(opt.env ?? {}), ...Object.fromEntries(pairs(path.join(temp, 'env'))),
      ...Object.fromEntries(s.env.map(([k, v]) => [k, fill(v, ctx)])),
      STANDIN_FILES: path.join(temp, 'does.json'), STANDIN_LOG: path.join(temp, 'log'), STANDIN_STEP: s.name,
    });
    for (const [k, v] of pairs(output)) ctx[`steps.${id}.outputs.${k}`] = v;
    outcome[s.name] = r.status === 0 ? 'success' : 'failure';
    ctx[`steps.${id}.outcome`] = outcome[s.name]!;
    stderr[s.name] = r.stderr;
    if (r.status !== 0 && !s.soft) failed = true;
  }
  const log = readFileSync(path.join(temp, 'log'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as ShardRun['log'][number]);
  const ran: Record<string, string[]> = {};
  for (const l of log) ran[l.step] = [...(ran[l.step] ?? []), ...l.files];
  return {
    ok: !failed, outcome, ran, log, stderr, temp, jobEnv: pairs(path.join(temp, 'env')),
    nodePerf: Object.fromEntries(pairs(path.join(temp, 'node.log')).map(([k, v]) => [k, v === 'unset' ? null : v])),
  };
}

const JUDGE = 'Judge the timing files';

// ── the Timing step and its judge ────────────────────────────────────────────

describe('a shard runs its timing files alone, after Test, and is judged on them', () => {
  const list = [entry(T1), entry(T2)];

  it('Test runs the ordinary files, Timing the whole of the split\'s timing list, one worker at a time, and the shard is green', () => {
    const r = runShard(tree({ timing: list }), [A, T1, B, T2]);
    expect(r.ran).toEqual({ Test: [A, B], Timing: [T1, T2] });
    expect(r.outcome).toMatchObject({ Test: 'success', Timing: 'success', [JUDGE]: 'success', 'Quarantined files': 'skipped' });
    expect(r.ok, JSON.stringify(r.stderr)).toBe(true);
    const timing = r.log.filter((l) => l.step === 'Timing');
    expect(timing, 'one run of the test runner').toHaveLength(1);
    // Without that config vitest reads no `CCRC_TEST_LIST`: it would run the whole suite here, on one worker.
    expect(timing[0]!.argv.slice(0, 3)).toEqual(['run', '--config', 'vitest.select.config.ts']);
    expect(timing[0]!.argv).toEqual(expect.arrayContaining(['--maxWorkers=1', '--no-file-parallelism']));
    expect(timing[0]!.argv.filter((a) => /^--(?:shard|retry)/.test(a))).toEqual([]);
    expect(r.log.map((l) => l.step), 'Timing starts after Test ended').toEqual(['Test', 'Timing']);
  });

  it('a skipped timing case reds the judge\'s STEP, though the runner exits 0', () => {
    const r = runShard(tree({ timing: list }), [A, T1, T2], { does: { [T2]: { named: 'skipped' } } });
    expect(r.outcome).toMatchObject({ Timing: 'success', [JUDGE]: 'failure' });
    expect(r.ok, 'the shard').toBe(false);
    expect(r.stderr[JUDGE]).toContain(`server/${T2}: skip: ${CASE}`);
  });

  it('a failed timing file reds the shard in the queue and on a pull request, and nothing retries it', () => {
    for (const event of ['merge_group', 'pull_request']) {
      const r = runShard(tree({ timing: list }), [A, T1, T2], { event, does: { [T1]: { state: 'failed' } } });
      expect(r.outcome, event).toMatchObject({ Test: 'success', Timing: 'failure', [JUDGE]: 'failure', 'Retry failed files once': 'skipped' });
      expect(r.ok, event).toBe(false);
      expect(r.log.filter((l) => l.files.includes(T1)), `${event}: it ran once`).toHaveLength(1);
      expect(r.stderr[JUDGE], event).toContain(`server/${T1}: fail`);
    }
  });

  it('a run cut off before its last file is red, and the judge names the file with no result', () => {
    const r = runShard(tree({ timing: list }), [T1, T2], { does: { [T2]: { cut: true } } });
    expect(r.outcome).toMatchObject({ Timing: 'failure', [JUDGE]: 'failure' });
    expect(r.stderr[JUDGE]).toContain(`server/${T2}: no result`);
    expect(r.stderr[JUDGE]).not.toContain(T1);
  });

  it('a red Test does not hide the timing files: both still run and are judged', () => {
    const r = runShard(tree({ timing: list }), [A, T1], { event: 'pull_request', does: { [A]: { state: 'failed' } } });
    expect(r.outcome).toMatchObject({ 'Plan the retry': 'failure', Timing: 'success', [JUDGE]: 'success' });
    expect(r.ran.Timing).toEqual([T1]);
    expect(r.ok).toBe(false);
  });

  it('a shard with no timing file runs neither step; a timing-only shard is decided by them', () => {
    const none = runShard(tree({ timing: list }), [A, B]);
    expect(none.outcome).toMatchObject({ Test: 'success', Timing: 'skipped', [JUDGE]: 'skipped' });
    expect(none.ok).toBe(true);
    const only = runShard(tree({ timing: list }), [T1, T2]);
    expect(only.ran).toEqual({ Timing: [T1, T2] });
    expect(only.ok, JSON.stringify(only.stderr)).toBe(true);
    const red = runShard(tree({ timing: list }), [T1, T2], { does: { [T2]: { state: 'failed' } } });
    expect(red.outcome).toMatchObject({ Test: 'success', 'Plan the retry': 'success' });
    expect(red.ok).toBe(false);
  });

  it('neither step may fail softly, be skipped by an earlier red, or carry a deadline of its own', () => {
    const names = stepsOf('server-shard').map((s) => s.name);
    expect(names.slice(names.indexOf('Test')).filter((n) => ['Test', 'Timing', JUDGE, 'Quarantined files'].includes(n))).toEqual(['Test', 'Timing', JUDGE, 'Quarantined files']);
    for (const name of ['Timing', JUDGE]) {
      const s = stepNamed('server-shard', name);
      expect(s.text, name).not.toContain('continue-on-error');
      expect(s.when.split(' && ').sort(), name).toEqual(['!cancelled()', "steps.quarantine.outputs.timing != ''"]);
      expect(s.text, `${name}: the job's own limit is the only one`).not.toMatch(/\btimeout\b|timeout-minutes/);
    }
    expect(job('server-shard')).toMatch(/^ {4}timeout-minutes: \d+$/m);
  });
});

describe('the Timing step and the judge see one CCRC_PERF', () => {
  it('whatever the job holds, the judge weighs an allowed skip against the value the step ran with', () => {
    const root = tree({ timing: [entry(T1, PERF_SKIP)] });
    const seen = [undefined, '0', '1'].map((perf) => {
      const r = runShard(root, [T1], { does: { [T1]: { named: 'skipped' } }, env: perf === undefined ? {} : { CCRC_PERF: perf } });
      const step = r.log.find((l) => l.step === 'Timing')?.perf;
      expect(r.nodePerf.timing, `the judge's value, the job's being ${perf}`).toBe(step);
      return [step, r.ok];
    });
    expect(seen).toEqual([[null, true], ['0', true], ['1', false]]);
  });

  it('nothing in the shard sets it: no step, no script, and no level of the workflow above them', () => {
    const above = code(CI_YML).slice(0, code(CI_YML).indexOf('\njobs:\n'));
    const deps = readFileSync(path.join(REPO, '.github', 'actions', 'server-deps', 'action.yml'), 'utf8');
    for (const [where, text] of [['the workflow', above], ['server-shard', job('server-shard')], ['server-deps', code(deps)]] as const) {
      expect(text, where).not.toContain('CCRC_PERF');
    }
    const r = runShard(tree({ timing: [entry(T1)], quarantine: [held(HELD)] }), [A, T1, HELD]);
    expect(r.jobEnv.map(([k]) => k)).toEqual(['SHARD_T0']);
  });

  it('the perf job takes no part: it reads no list, splits and judges nothing, and still sets the variable itself', () => {
    const perf = job('server-perf');
    expect(perf).not.toMatch(/retry\.mjs|timing|CCRC_TEST_LIST/i);
    expect(perf.match(/^ +CCRC_PERF: .*$/gm)).toEqual(["          CCRC_PERF: '1'"]);
  });
});

// ── the split ────────────────────────────────────────────────────────────────

describe('each file is assigned once, by the day the plan was made on', () => {
  const list = [entry(T1), entry(T2), entry(BOTH)];
  const files = [A, B, C, HELD, BOTH, T1, T2];

  it('packed or not, a file on both lists is held through its expiry day and is a required timing check after it', () => {
    const root = tree({ timing: list, quarantine: [held(BOTH)] });
    for (const shard of ['', '1/2']) {
      const on = runShard(root, [A, B, BOTH], { shard, day: '2026-12-28' });
      expect([on.ran['Quarantined files'], on.ran.Timing, on.ok], `its expiry day, shard "${shard}"`).toEqual([[BOTH], undefined, true]);
      const after = runShard(root, [A, B, BOTH], { shard, day: '2026-12-29' });
      expect([after.ran['Quarantined files'], after.ran.Timing, after.ok], `the day after, shard "${shard}"`).toEqual([undefined, [BOTH], true]);
    }
  });

  it('the quarantine report reads the entries on the split\'s day, so it names the issue of a file its own clock would call expired', () => {
    const r = runShard(tree({ quarantine: [{ ...held(HELD), expires: '2020-01-01' }] }), [A, HELD], { day: '2020-01-01' });
    expect(r.ran).toEqual({ Test: [A], 'Quarantined files': [HELD] });
    expect(JSON.parse(readFileSync(path.join(r.temp, 'flakes', 'quarantine.json'), 'utf8'))).toMatchObject([{ file: `server/${HELD}`, issue: '#1', state: 'pass' }]);
  });

  it('with fewer ordinary files than shards, vitest refuses Test\'s --shard: that shard is red, never green, and its timing file still runs', () => {
    const r = runShard(tree({ timing: list }), [A, T1], { shard: '1/2' });
    expect(r.stderr.Test).toContain('2 shards over 1 test files');
    expect(r.outcome).toMatchObject({ 'Plan the retry': 'failure', Timing: 'success', [JUDGE]: 'success' });
    expect([r.ran, r.ok]).toEqual([{ Timing: [T1] }, false]);
  });

  it('a run whose plan handed over no day is red, never one that holds every entry', () => {
    const r = runShard(tree({ timing: list, quarantine: [held(BOTH)] }), [A, BOTH], { day: '' });
    expect(r.outcome['Quarantine list']).toBe('failure');
    expect(r.stderr['Quarantine list']).toContain('YYYY-MM-DD');
    expect([r.ran, r.ok]).toEqual([{}, false]);
  });

  it('with no durations, every timing and held file runs on exactly one shard, and a held one on a shard past the first', () => {
    const root = tree({ timing: list, quarantine: [held(HELD)] });
    const plan = planShards(files.map((f) => `server/${f}`), null, { targetMs: 5000, min: 1, max: 3, workers: 2, defaultMs: 5000 }, { solo: soloFiles(root, '2026-12-23') });
    const rows = toMatrix(plan).include;
    expect(rows.map((r) => r.vitest_shard)).toEqual(['1/3', '2/3', '3/3']);
    const runsOf = rows.map((r) => runShard(root, r.files.split(' '), { shard: r.vitest_shard }));
    // Sorted: fx-held, fx-timing-held, fx-timing-one, fx-timing-two; dealt 1, 2, 3, 1.
    expect(runsOf.map((r) => r.ran.Timing ?? [])).toEqual([[T2], [BOTH], [T1]]);
    expect(runsOf.map((r) => r.ran['Quarantined files'] ?? [])).toEqual([[HELD], [], []]);
    expect(runsOf.flatMap((r) => Object.values(r.ran).flat()).sort(), 'every file, once').toEqual([...files].sort());
    expect(runsOf.map((r) => r.ok)).toEqual([true, true, true]);
    // The Quarantine step runs its own list whole. Two held files put one of them on shard 2, where a `--shard=2/3` over
    // a list of one file would run nothing.
    const two = runShard(tree({ quarantine: [held(HELD), held(B)] }), files, { shard: '2/3' });
    expect(two.ran['Quarantined files']).toEqual([HELD]);
  });

  it('splitShard deals the files alone in sorted order, whatever order it is given, and refuses a shard that is not i/n', () => {
    const o = { files: ['z', 'c', 'a', 'x', 'b'], held: new Set(['c']), timing: new Set(['a', 'b', 'c']) };
    expect(['1/2', '2/2'].map((shard) => splitShard({ ...o, shard }))).toEqual([
      { test: ['z', 'x'], timing: ['a'], held: ['c'] }, { test: ['z', 'x'], timing: ['b'], held: [] },
    ]);
    expect(splitShard({ ...o, shard: null })).toEqual({ test: ['z', 'x'], timing: ['a', 'b'], held: ['c'] });
    for (const shard of ['', '0/2', '3/2', '1', '1/2/3', 'a/b']) expect(() => splitShard({ ...o, shard }), shard).toThrow(/i\/n/);
  });
});

// ── the list ─────────────────────────────────────────────────────────────────

describe('the timing list: absent is none; anything it cannot read is red', () => {
  const broken: Array<[string, string]> = [
    ['cut short', '[{'], ['empty', ''], ['not an array', '{}'], ['null', 'null'],
    ['an entry with no case', JSON.stringify([{ file: `server/${T1}`, cases: [] }])],
    ['an entry with no file', JSON.stringify([{ cases: [{ pattern: 'x' }] }])],
    ['a file of another package', JSON.stringify([{ file: 'pwa/test/x.test.ts', cases: [{ pattern: 'x' }] }])],
    ['a file listed twice', JSON.stringify([entry(T1), entry(T1)])],
    ['a case with no pattern', JSON.stringify([{ file: `server/${T1}`, cases: [{}] }])],
    ['a pattern that is no expression', JSON.stringify([{ file: `server/${T1}`, cases: [{ pattern: '(' }] }])],
    ['an allowed skip with no condition', JSON.stringify([{ file: `server/${T1}`, cases: [{ pattern: 'x', allowedSkip: { reason: 'y' } }] }])],
    ['an allowed skip with a condition nobody reads', JSON.stringify([{ file: `server/${T1}`, cases: [{ pattern: 'x', allowedSkip: { ...PERF_SKIP, unless: 'z' } }] }])],
  ];

  it.each(broken)('%s: the split fails, so the shard is red and runs nothing', (_what, text) => {
    const root = tree({ timing: text });
    const r = runShard(root, [A, T1]);
    expect(r.outcome['Quarantine list']).toBe('failure');
    expect([r.ran, r.ok]).toEqual([{}, false]);
    expect(r.stderr['Quarantine list']).toContain('the timing list');
    expect(() => soloFiles(root, '2026-12-23'), 'nor does a planner cost with it').toThrow('the timing list');
  });

  it('a list that is there and cannot be opened throws; only a path with nothing at it is no list', () => {
    const dir = mkTmp('ccrc-ci-timing-list-');
    expect(readTimingList(path.join(dir, 'absent.json'))).toEqual([]);
    mkdirSync(path.join(dir, 'a-directory.json'));
    symlinkSync(path.join(dir, 'gone.json'), path.join(dir, 'dangling.json'));
    for (const f of ['a-directory.json', 'dangling.json']) expect(() => readTimingList(path.join(dir, f)), f).toThrow('could not be read');
  });

  it('with no list a shard runs as it did: every file in Test, and neither new step', () => {
    const r = runShard(tree({}), [A, T1, B]);
    expect(r.ran).toEqual({ Test: [A, T1, B] });
    expect(r.outcome).toMatchObject({ Timing: 'skipped', [JUDGE]: 'skipped' });
    expect(r.ok).toBe(true);
  });

  it('the rules hold a well-formed list, allowed skips included', () => {
    expect(timingListProblems([entry(T1), entry(T2, PERF_SKIP)])).toEqual([]);
  });
});

// ── the judge and the retry plan ─────────────────────────────────────────────

describe('the judge', () => {
  const list = [entry(T1), entry(T2, PERF_SKIP)];
  const row = (file: string, state: string, named: string): { name: string; state: string; cases: Array<{ name: string; state: string }> } =>
    ({ name: file, state, cases: [{ name: CASE, state: named }, { name: 'a fixture > another case', state: 'pass' }] });

  /** `retry.mjs timing` over T1 (passing) and T2 as given. */
  function judge(second: ReturnType<typeof row> | null, env: Record<string, string> = {}): { status: number | null; stderr: string } {
    const root = tree({ timing: list });
    const results = path.join(root, 'timing.json');
    const rows = [row(T1, 'pass', 'pass'), ...(second ? [second] : [])].map((r) => ({ ...r, name: path.join(root, 'server', r.name) }));
    writeFileSync(results, JSON.stringify({ testResults: rows }));
    const r = spawnSync(process.execPath, ['../.github/ci/retry.mjs', 'timing', '--package', 'server', '--files', `${T1} ${T2}`, '--results', results],
      { cwd: path.join(root, 'server'), encoding: 'utf8', env: { PATH: process.env.PATH ?? '', ...env } });
    return { status: r.status, stderr: r.stderr };
  }

  it('judges every file it is given: the second skipped, missing, failed or short of a case is red by name', () => {
    expect(judge(row(T2, 'pass', 'pass'))).toMatchObject({ status: 0 });
    const reds: Array<[string, ReturnType<typeof row> | null, string]> = [
      ['skipped', row(T2, 'skip', 'skip'), 'skip'],
      ['missing', null, 'no result'],
      ['failed, though each named case passed', row(T2, 'fail', 'pass'), 'fail'],
      ['a named case failed', row(T2, 'pass', 'fail'), 'fail'],
      ['no case matches', { ...row(T2, 'pass', 'pass'), cases: [] }, 'no reported case matches'],
    ];
    for (const [what, second, why] of reds) {
      const r = judge(second);
      expect(r.status, what).toBe(1);
      expect(r.stderr, what).toContain(`server/${T2}: ${why}`);
      expect(r.stderr, `${what}: only the file at fault`).not.toContain(T1);
    }
  });

  it('lets an allowed skip through only while its condition holds, and refuses one that no entry records', () => {
    expect(judge(row(T2, 'pass', 'skip')).status, 'CCRC_PERF unset').toBe(0);
    expect(judge(row(T2, 'pass', 'skip'), { CCRC_PERF: '1' }).status, 'CCRC_PERF=1').toBe(1);
    const results = [row(`server/${T1}`, 'pass', 'skip')];
    expect(judgeTiming({ files: [`server/${T1}`], list, results, env: {} })).toEqual([`server/${T1}: skip: ${CASE}`]);
    expect(judgeTiming({ files: ['server/test/x.test.ts'], list, results, env: {} })).toEqual(['server/test/x.test.ts: not on the timing list, so no case of it is named']);
  });

  it('a report that is torn, or was never written, is red and names every file due', () => {
    const root = tree({ timing: list });
    writeFileSync(path.join(root, 'torn.json'), '{"testResults": [');
    for (const report of ['torn.json', 'never-written.json']) {
      const r = spawnSync(process.execPath, ['../.github/ci/retry.mjs', 'timing', '--package', 'server', '--files', `${T1} ${T2}`, '--results', path.join(root, report)],
        { cwd: path.join(root, 'server'), encoding: 'utf8', env: { PATH: process.env.PATH ?? '' } });
      expect(r.status, report).toBe(1);
      for (const f of [T1, T2]) expect(r.stderr, report).toContain(`server/${f}: no result`);
    }
  });

  it('the retry plan never plans a timing file, on any event, and its failure stays red', () => {
    /** `retry.mjs plan` over nine passing files and a failed T1. */
    const plan = (root: string, event: string): [number | null, string[]] => {
      const report = path.join(root, 'times.json');
      const names = [...Array.from({ length: 9 }, (_, i) => `test/p${i}.test.ts`), T1];
      writeFileSync(report, JSON.stringify({ testResults: names.map((f) => ({ name: path.join(root, 'server', f), state: f === T1 ? 'fail' : 'pass' })) }));
      const r = spawnSync(process.execPath, ['../.github/ci/retry.mjs', 'plan', '--package', 'server', '--event', event, '--exit', '1', '--results', report],
        { cwd: path.join(root, 'server'), encoding: 'utf8', env: { PATH: process.env.PATH ?? '' } });
      return [r.status, r.stdout.trim().split('\n')];
    };
    const listed = tree({ timing: list });
    for (const event of ['merge_group', 'push', 'schedule', 'workflow_dispatch', 'pull_request']) {
      expect(plan(listed, event), event).toEqual([1, ['verdict=red', 'retry=']]);
    }
    expect(plan(tree({}), 'merge_group'), 'an ordinary file is retried as before').toEqual([0, ['verdict=retry', `retry=${T1}`]]);
  });
});

// ── the reporter ─────────────────────────────────────────────────────────────

describe('the reporter records each case where the Timing step asks it to', () => {
  it('names a case by its suites and title joined by " > ", with its own state', () => {
    const dir = mkTmp('ccrc-ci-timing-reporter-');
    mkdirSync(path.join(dir, 'test'));
    writeFileSync(path.join(dir, 'test', 'x.test.ts'), "import { describe, it, expect } from 'vitest';\n"
      + "describe('outer', () => { describe('inner', () => { it('ran', () => { expect(1).toBe(1); }); it.runIf(false)('gated', () => {}); }); });\nit('failed', () => { expect(1).toBe(2); });\n");
    const out = path.join(dir, 'timing.json');
    const r = spawnSyncGroup(process.execPath, [path.join(SERVER, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--root', dir,
      `--reporter=${path.join(REPO, '.github', 'ci', 'file-times-reporter.mjs')}`], { cwd: dir, encoding: 'utf8', timeout: 45_000, env: { ...process.env, CCRC_FILE_TIMES_OUT: out, CCRC_CASE_STATES: '1' } });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(1);
    const rows = (JSON.parse(readFileSync(out, 'utf8')) as { testResults: Array<{ state: string; cases: unknown }> }).testResults;
    expect(rows.map((t) => [t.state, t.cases])).toEqual([['fail', [
      { name: 'outer > inner > ran', state: 'pass' }, { name: 'outer > inner > gated', state: 'skip' }, { name: 'failed', state: 'fail' },
    ]]]);
  }, 60_000);
});

// ── the planners ─────────────────────────────────────────────────────────────

describe('the planners decide the day once and charge a timing file as solo', () => {
  const day = '2026-12-28';
  const file = (n: string): string => `server/test/${n}.test.ts`;
  const git = (cwd: string, ...a: string[]): string => execFileSync('git', a, {
    cwd, encoding: 'utf8', env: { PATH: process.env.PATH ?? '', HOME: cwd, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' },
  });

  /** A repository of four server tests (one a guard suite, which the fast plan always runs) and the two lists. */
  function repo(timing: TimingEntry[] | string | undefined, quarantine: unknown[] = []): string {
    const dir = mkTmp('ccrc-ci-timing-repo-');
    const write = (rel: string, text: string): void => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
    for (const n of ['a', 'b', 'slow', 'x-census']) write(file(n), '');
    git(dir, 'init', '-q', '-b', 'main');
    git(dir, 'add', '-A');
    git(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'base');
    write('.github/ci/quarantine.json', JSON.stringify(quarantine));
    if (timing !== undefined) write(TIMING_LIST, typeof timing === 'string' ? timing : JSON.stringify(timing));
    return dir;
  }

  interface Planned { status: number | null; out: Record<string, string>; rows: string[][] }
  /** `slowMs` is what the last full run recorded for `slow`; the other three took 5 s each. */
  function plan(script: string, dir: string, slowMs: number, args: string[]): Planned {
    const temp = mkTmp('ccrc-ci-timing-plan-');
    const output = path.join(temp, 'output');
    writeFileSync(output, '');
    writeFileSync(path.join(temp, 'times.json'), JSON.stringify(Object.fromEntries(['a', 'b', 'slow', 'x-census'].map((n) => [file(n), n === 'slow' ? slowMs : 5_000]))));
    const r = spawnSync(process.execPath, [path.join(REPO, '.github', 'ci', script), '--repo', dir, ...args, '--times', path.join(temp, 'times.json')],
      { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH ?? '', HOME: temp, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: path.join(temp, 'summary') } });
    const out = Object.fromEntries(pairs(output));
    const rows = out.server_matrix ? (JSON.parse(out.server_matrix) as { include: Array<{ files: string }> }).include.map((s) => s.files.split(' ').sort()) : [];
    return { status: r.status, out, rows };
  }
  // linuxFull packs 600 s a shard at two workers: 1,015 s of file time is one shard, and 2,015 s is two.
  const full = (dir: string, extra: string[] = []): Planned => plan('select.mjs', dir, 1_000_000, ['--event', 'merge_group', ...extra]);
  // linuxFast packs 120 s: 215 s of file time is one shard, and 415 s is two.
  function fast(dir: string, extra: string[] = []): Planned {
    const temp = mkTmp('ccrc-ci-timing-related-');
    writeFileSync(path.join(temp, 'related.json'), JSON.stringify(['a', 'b', 'slow'].map((n) => ({ file: path.join(dir, file(n)) }))));
    writeFileSync(path.join(temp, 'untraced.json'), '[]');
    return plan('fast-plan.mjs', dir, 200_000, ['--base', 'HEAD', '--related', path.join(temp, 'related.json'), '--untraced', path.join(temp, 'untraced.json'), ...extra]);
  }
  const SLOW = [{ file: file('slow'), cases: [{ pattern: 'x' }] }];
  const heldSlow = [{ file: file('slow'), issue: '#1', added: '2026-12-14', expires: day, reason: 'x' }];

  it('the fast plan, by its own call, charges a timing file at both workers, which a plan with no list does not', () => {
    const plain = fast(repo(undefined));
    const solo = fast(repo(SLOW));
    expect([plain.status, solo.status, plain.out.fallback, solo.out.fallback]).toEqual([0, 0, '', '']);
    expect([plain.rows.length, solo.rows.length]).toEqual([1, 2]);
    expect(solo.rows).toContainEqual(['test/slow.test.ts']);
    expect(solo.rows.flat().sort(), 'the selection is the same').toEqual(plain.rows.flat());
  });

  it('select, for a full run, charges it the same, and the macOS plan is untouched', () => {
    const plain = full(repo(undefined));
    const solo = full(repo(SLOW));
    expect([plain.status, solo.status]).toEqual([0, 0]);
    expect([plain.rows.length, solo.rows.length]).toEqual([1, 2]);
    expect(solo.rows).toContainEqual(['test/slow.test.ts']);
    expect(solo.out.macos_matrix).toBe(plain.out.macos_matrix);
  });

  it('a list select cannot read is no plan', () => {
    const torn = full(repo('[{'));
    expect(torn.status).not.toBe(0);
    expect(torn.out.server_matrix).toBeUndefined();
  });

  it('select says which day it planned on, and both planners hold an entry by the day they are given', () => {
    expect(full(repo(undefined)).out.day).toBe(new Date().toISOString().slice(0, 10));
    const dir = repo(undefined, heldSlow);
    const on = full(dir, ['--today', day]);
    const after = full(dir, ['--today', '2026-12-29']);
    expect([on.out.day, after.out.day]).toEqual([day, '2026-12-29']);
    expect([on.rows.length, after.rows.length], 'held, then expired').toEqual([2, 1]);
    expect([day, '2026-12-29'].map((d) => fast(dir, ['--today', d]).rows.length), 'the fast plan, on the same two days').toEqual([2, 1]);
    for (const bad of ['', 'today', '2026-13-01']) expect(full(dir, ['--today', bad]).status, `a day of ${JSON.stringify(bad)}`).not.toBe(0);
  });

  it('ci.yml carries select\'s day to the fast plan and to every shard\'s split', () => {
    expect(job('select')).toContain('\n      day: ${{ steps.select.outputs.day }}\n');
    const handed = '${{ needs.select.outputs.day }}';
    const planStep = stepNamed('fast-plan', 'Plan');
    expect(planStep.env).toContainEqual(['DAY', handed]);
    // The Plan step's own script, with the planner a stand-in that records what it was handed.
    const dir = mkTmp('ccrc-ci-timing-planstep-');
    const bin = path.join(dir, 'server', 'node_modules', '.bin');
    mkdirSync(bin, { recursive: true });
    for (const [name, body] of Object.entries({ vitest: 'echo "[]"', git: 'echo base', node: `printf '%s\\n' "$@" > '${dir}/argv'` })) {
      writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`);
      chmodSync(path.join(bin, name), 0o755);
    }
    const r = bash(planStep.script!, dir, { PATH: `${bin}:${process.env.PATH ?? ''}`, RUNNER_TEMP: dir, GITHUB_WORKSPACE: dir, BASE: 'b', DAY: day, UNTRACED: '[]', FALLBACK_MATRIX: '{}', FALLBACK_COUNT: '1' });
    expect(r.status, r.stderr).toBe(0);
    const argv = readFileSync(path.join(dir, 'argv'), 'utf8').split('\n');
    expect(argv[argv.indexOf('--today') + 1]).toBe(day);
    const splitStep = stepNamed('server-shard', 'Quarantine list');
    expect(splitStep.env).toContainEqual(['DAY', handed]);
    expect(splitStep.env).toContainEqual(['VITEST_SHARD', '${{ matrix.vitest_shard }}']);
  });
});

// ── the durations and the verify report ──────────────────────────────────────

describe('the Timing step\'s report is kept: the next plan and the post-merge report read it', () => {
  /** What a shard's `Keep the durations` would upload, laid out as `download-artifact` leaves several artifacts. */
  function uploaded(run: ShardRun): string {
    const temp = mkTmp('ccrc-ci-timing-times-');
    const keep = stepsOf('server-shard').find((s) => s.name === 'Keep the durations')!;
    const kept = [...keep.text.matchAll(/^ {12}\$\{\{ runner\.temp \}\}\/(\S+)$/gm)].map((m) => m[1]!);
    mkdirSync(path.join(temp, 'times', 'times-1'), { recursive: true });
    for (const f of kept) if (existsSync(path.join(run.temp, f))) copyFileSync(path.join(run.temp, f), path.join(temp, 'times', 'times-1', f));
    return temp;
  }
  const merge = (root: string, temp: string): Record<string, number> => {
    const r = bash(stepNamed('times-build', 'Merge the durations').script!, root, { PATH: process.env.PATH ?? '', RUNNER_TEMP: temp });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    return JSON.parse(readFileSync(path.join(temp, 'ci-cache', 'testtimes.json'), 'utf8')) as Record<string, number>;
  };

  it('a timing file\'s own time reaches the durations, in both layouts of the download, so no plan charges it the median', () => {
    const root = tree({ timing: [entry(T1)] });
    const temp = uploaded(runShard(root, [A, T1]));
    expect(merge(root, temp)).toEqual({ [`server/${A}`]: 77_000, [`server/${T1}`]: 77_000 });
    // One artifact alone lands straight in the path.
    cpSync(path.join(temp, 'times', 'times-1'), path.join(temp, 'times'), { recursive: true });
    rmSync(path.join(temp, 'times', 'times-1'), { recursive: true });
    expect(merge(root, temp)).toEqual({ [`server/${A}`]: 77_000, [`server/${T1}`]: 77_000 });
  });

  it('a shard uploads it whatever the shard\'s own result, so a red one\'s report is not lost', () => {
    const keep = stepNamed('server-shard', 'Keep the durations');
    expect(keep.when.split(' && ').sort()).toEqual(['always()', "needs.select.outputs.tests == 'full'"]);
  });

  it('a timing file that failed on main is named in the post-merge verify report', () => {
    const root = tree({ timing: [entry(T1)] });
    const temp = uploaded(runShard(root, [A, T1], { event: 'push', does: { [T1]: { state: 'failed' } } }));
    const write = stepNamed('post-merge-verify', 'Write the report');
    const env = Object.fromEntries(write.env.map(([k, v]) => [k, fill(v, { 'runner.temp': temp, 'github.sha': 'h', 'github.event.before': 'b' })]));
    const from = stepNamed('post-merge-verify', "Fetch the server shards' times").text;
    expect(from).toContain('          path: ${{ runner.temp }}/verify/times\n');
    mkdirSync(path.join(temp, 'verify'), { recursive: true });
    cpSync(path.join(temp, 'times'), path.join(temp, 'verify', 'times'), { recursive: true });
    const r = bash(write.script!, root, { PATH: process.env.PATH ?? '', ...env });
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(readFileSync(env.OUT!, 'utf8'))).toMatchObject({ failedFiles: [`server/${T1}`] });
  });
});
