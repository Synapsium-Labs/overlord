// A browser timing check runs alone (issues #3589 and #4660; docs/superpowers/specs/2026-12-23-ci-browser-timing-design.md).
// The scenarios read the real list, pwa/browser/timing-files.json, and run the browser job as ci.yml writes it: its own
// steps, conditions and commands, from the split on, with the real split, sharder, retry plan, judge and reporter. Only
// vitest is a stand-in: it works out which files it was given, shards them with the browser config's own `balancedShard`
// (pwa/browser/slowFirst.ts, which its process loads), and hands the real reporter the results a scenario names.
// A pinned scenario file holds nothing but its scenarios, so each of the four that run the job carries the same runner.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

describe('a browser timing check runs alone', () => {
  // @promise TBD-browser-alone
  it.fails('a listed browser file runs in one shard\'s Timing step after Test, alone, and in no Test step, for any number of shards', () => {
    type Attempt = { state: string; cases?: Record<string, string> };
    type Call = { step: string; named: string[]; opts: Record<string, string[]>; ran: string[] };
    type Step = { name?: string; id?: string; if?: string; env?: Record<string, string>; run?: string; 'working-directory'?: string; 'continue-on-error'?: boolean };
    const repo = path.resolve(__dirname, '../..');
    const { jobs } = parse(readFileSync(path.join(repo, '.github/workflows/ci.yml'), 'utf8')) as { jobs: { 'browser-pwa': { steps: Step[] } } };
    const { steps } = jobs['browser-pwa'];
    const suite = readdirSync(path.join(repo, 'pwa/browser'), { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.browser\.test\.tsx?$/.test(f)).map((f) => `browser/${f}`).sort();
    const dir = mkdtempSync(path.join(tmpdir(), 'ccrc-browser-timing-alone-'));
    try {
      writeFileSync(path.join(dir, 'vitest.mjs'), `
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const at = (name) => path.join(process.env.SIM, name);
const { suite, world } = JSON.parse(readFileSync(at('sim.json'), 'utf8'));
const calls = JSON.parse(readFileSync(at('calls.json'), 'utf8'));
const valued = ['--config', '--exclude', '--shard', '--maxWorkers', '--reporter'];
const args = process.argv.slice(3).flatMap((a) => (valued.includes(a.split('=')[0]) && a.includes('=') ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a]));
const opts = {};
const named = [];
for (let i = 0; i < args.length; i++) {
  if (valued.includes(args[i])) (opts[args[i]] ??= []).push(args[++i]);
  else if (args[i].startsWith('--')) opts[args[i]] = [];
  else named.push(args[i]);
}
const found = suite.filter((f) => !(opts['--exclude'] ?? []).includes(f) && (named.length === 0 || named.some((n) => f.includes(n))));
const [index, count] = (opts['--shard']?.[0] ?? '1/1').split('/').map(Number);
const ran = count === 1 ? found : (await import(pathToFileURL(path.resolve('browser/slowFirst.ts')).href)).balancedShard(found, index, count, (f) => f);
const { default: Reporter } = await import(pathToFileURL(path.resolve(opts['--reporter'].find((r) => r.endsWith('.mjs')))).href);
const reporter = new Reporter();
let failed = ran.length === 0 && !('--passWithNoTests' in opts);
for (const f of ran) {
  const attempts = world[f] ?? [{ state: 'passed' }];
  const { state, cases } = attempts[Math.min(calls.filter((c) => c.ran.includes(f)).length, attempts.length - 1)];
  if (state === 'none') continue;
  failed ||= state === 'failed';
  reporter.onTestModuleEnd({
    moduleId: path.resolve(f), state: () => state,
    children: { allTests: () => Object.entries(cases ?? {}).map(([fullName, s]) => ({ fullName, result: () => ({ state: s }) })) },
    diagnostic: () => ({ environmentSetupDuration: 0, prepareDuration: 0, setupDuration: 0, collectDuration: 0, duration: 1 }),
  });
}
reporter.onTestRunEnd();
writeFileSync(at('calls.json'), JSON.stringify([...calls, { step: process.env.STEP, named, opts, ran }]));
process.exitCode = failed ? 1 : 0;
`);
      const runJob = (o: { shard: string; event: string; reach?: string; held?: string[]; world?: Record<string, Attempt[]>; unrun?: string }): { red: boolean; calls: Call[] } => {
        const sim = mkdtempSync(path.join(dir, 'job-'));
        writeFileSync(path.join(sim, 'calls.json'), '[]');
        writeFileSync(path.join(sim, 'sim.json'), JSON.stringify({ suite, world: o.world ?? {} }));
        writeFileSync(path.join(sim, 'held.json'), JSON.stringify((o.held ?? []).map((f) => (
          { file: `pwa/${f}`, issue: '#3589', added: '2026-12-20', expires: '2026-12-30', reason: 'x' }))));
        const [shard = '', total = ''] = o.shard.split('/');
        const known = new Map([['env.CCRC_LEG', 'run'], ['github.event_name', o.event], ['matrix.shard', shard], ['matrix.total', total],
          ['runner.temp', sim], ['steps.reach.outputs.skip', o.reach ?? '']]);
        const fill = (text: string): string => text.replace(/\$\{\{\s*(.*?)\s*\}\}/g, (_, e: string) => known.get(e) ?? '');
        let red = false;
        const due = (step: Step): boolean => {
          const terms = (step.if ?? '').replace(/^\$\{\{|\}\}$/g, '').split('&&').map((t) => t.trim()).filter(Boolean);
          return (!red || terms.includes('!cancelled()')) && terms.filter((t) => t !== '!cancelled()').every((t) => {
            const among = /^contains\(fromJSON\('(.*)'\), (\S+)\)$/.exec(t);
            if (among) return (JSON.parse(among[1] ?? '') as string[]).includes(known.get(among[2] ?? '') ?? '');
            const is = /^(\S+) (==|!=) '(.*)'$/.exec(t);
            expect(is, `a condition this runner can read: ${t}`).not.toBeNull();
            return ((known.get(is?.[1] ?? '') ?? '') === is?.[3]) === (is?.[2] === '==');
          });
        };
        for (const step of steps.slice(steps.findIndex((s) => s.run?.includes('retry.mjs quarantine ')))) {
          if (!step.run || step.name === o.unrun || !due(step)) continue;
          const out = path.join(sim, 'output');
          writeFileSync(out, '');
          const script = fill(step.run).replaceAll('./node_modules/.bin/vitest', `node --experimental-strip-types --no-warnings ${path.join(dir, 'vitest.mjs')}`)
            .replace(/retry\.mjs (quarantine|plan) /g, `retry.mjs $1 --today 2026-12-23 --quarantine ${path.join(sim, 'held.json')} `);
          const env = Object.entries({ ...step.env, SIM: sim, STEP: step.name ?? '', CCRC_LEG: 'run', RUNNER_TEMP: sim, GITHUB_OUTPUT: out });
          const r = spawnSync('env', ['-u', 'GITHUB_STEP_SUMMARY', ...env.map(([k, v]) => `${k}=${fill(String(v))}`), 'bash', '-e', '-c', script],
            { cwd: path.join(repo, step['working-directory'] ?? '.'), encoding: 'utf8' });
          for (const m of readFileSync(out, 'utf8').matchAll(/^([\w-]+)=(.*)$/gm)) known.set(`steps.${step.id ?? ''}.outputs.${m[1] ?? ''}`, m[2] ?? '');
          const failed = r.status !== 0 && step['continue-on-error'] !== true;
          known.set(`steps.${step.id ?? ''}.outcome`, r.status === 0 ? 'success' : 'failure');
          red ||= failed;
        }
        return { red, calls: JSON.parse(readFileSync(path.join(sim, 'calls.json'), 'utf8')) as Call[] };
      };

      const file = 'browser/programme-runs-tab.browser.test.ts';
      const names = steps.map((s) => s.name ?? '');
      expect(names, 'the browser job has a Timing step').toContain('Timing');
      expect(names.indexOf('Timing')).toBeGreaterThan(names.indexOf('Test'));
      // Test's own conditions, so a change that cannot reach the browser tests runs neither; and never in a cancelled run.
      const terms = (name: string): string[] => (steps.at(names.indexOf(name))?.if ?? '').replace(/^\$\{\{|\}\}$/g, '').split('&&').map((t) => t.trim());
      expect(terms('Timing')).toEqual(expect.arrayContaining([...terms('Test'), '!cancelled()']));

      const inTiming = (calls: Call[]): string[] => calls.filter((c) => c.step === 'Timing').flatMap((c) => c.ran);
      for (const total of [1, 2, 5, 7]) {
        const shards = Array.from({ length: total }, (_, k) => runJob({ shard: `${k + 1}/${total}`, event: 'merge_group' }).calls);
        const timed = shards.flatMap(inTiming).sort();
        expect(timed.filter((f) => f === file), `of ${total} shards, one Timing step has the file`).toEqual([file]);
        for (const calls of shards) {
          expect(calls.map((c) => c.step), 'Test, then Timing on the shard that was dealt a file').toEqual(inTiming(calls).length > 0 ? ['Test', 'Timing'] : ['Test']);
          for (const c of calls.filter((x) => x.step === 'Timing')) {
            expect(c.opts['--maxWorkers'], 'one worker').toEqual(['1']);
            expect(Object.keys(c.opts)).toContain('--no-file-parallelism');
            expect(Object.keys(c.opts).filter((k) => k === '--shard' || k.startsWith('--retry')), 'no vitest shard and no retry').toEqual([]);
          }
        }
        const listed = (JSON.parse(readFileSync(path.join(repo, 'pwa/browser/timing-files.json'), 'utf8')) as { file: string }[]).map((e) => e.file.replace('pwa/', ''));
        expect(shards.flatMap((calls) => calls.filter((c) => c.step === 'Test').flatMap((c) => c.ran)).filter((f) => listed.includes(f)), 'no Test step has a listed file').toEqual([]);
        expect(timed, 'the Timing steps have the listed files, each once, and nothing beside them').toEqual([...listed].sort());
      }

      // An ordinary file that fails, on a pull request and past its retry in the queue, does not stop the Timing step.
      const world = { 'browser/run-tally.browser.test.ts': [{ state: 'failed' }] };
      for (const event of ['pull_request', 'merge_group']) {
        expect(inTiming(runJob({ shard: '1/1', event, world }).calls), `${event}: Timing still runs`).toContain(file);
      }
      expect(runJob({ shard: '1/1', event: 'pull_request', reach: 'true' }), 'a change that cannot reach the browser tests').toEqual({ red: false, calls: [] });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);

  // @promise TBD-browser-coverage
  it.fails('each browser file has one place across the Test, Timing and Quarantined steps, and a listed file\'s place is Timing', () => {
    type Attempt = { state: string; cases?: Record<string, string> };
    type Call = { step: string; named: string[]; opts: Record<string, string[]>; ran: string[] };
    type Step = { name?: string; id?: string; if?: string; env?: Record<string, string>; run?: string; 'working-directory'?: string; 'continue-on-error'?: boolean };
    const repo = path.resolve(__dirname, '../..');
    const { jobs } = parse(readFileSync(path.join(repo, '.github/workflows/ci.yml'), 'utf8')) as
      { jobs: { 'browser-pwa': { strategy: { matrix: { shard: number[]; total: number[] } }; steps: Step[] } } };
    const { steps, strategy } = jobs['browser-pwa'];
    const suite = readdirSync(path.join(repo, 'pwa/browser'), { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.browser\.test\.tsx?$/.test(f)).map((f) => `browser/${f}`).sort();
    const dir = mkdtempSync(path.join(tmpdir(), 'ccrc-browser-timing-coverage-'));
    try {
      writeFileSync(path.join(dir, 'vitest.mjs'), `
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const at = (name) => path.join(process.env.SIM, name);
const { suite, world } = JSON.parse(readFileSync(at('sim.json'), 'utf8'));
const calls = JSON.parse(readFileSync(at('calls.json'), 'utf8'));
const valued = ['--config', '--exclude', '--shard', '--maxWorkers', '--reporter'];
const args = process.argv.slice(3).flatMap((a) => (valued.includes(a.split('=')[0]) && a.includes('=') ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a]));
const opts = {};
const named = [];
for (let i = 0; i < args.length; i++) {
  if (valued.includes(args[i])) (opts[args[i]] ??= []).push(args[++i]);
  else if (args[i].startsWith('--')) opts[args[i]] = [];
  else named.push(args[i]);
}
const found = suite.filter((f) => !(opts['--exclude'] ?? []).includes(f) && (named.length === 0 || named.some((n) => f.includes(n))));
const [index, count] = (opts['--shard']?.[0] ?? '1/1').split('/').map(Number);
const ran = count === 1 ? found : (await import(pathToFileURL(path.resolve('browser/slowFirst.ts')).href)).balancedShard(found, index, count, (f) => f);
const { default: Reporter } = await import(pathToFileURL(path.resolve(opts['--reporter'].find((r) => r.endsWith('.mjs')))).href);
const reporter = new Reporter();
let failed = ran.length === 0 && !('--passWithNoTests' in opts);
for (const f of ran) {
  const attempts = world[f] ?? [{ state: 'passed' }];
  const { state, cases } = attempts[Math.min(calls.filter((c) => c.ran.includes(f)).length, attempts.length - 1)];
  if (state === 'none') continue;
  failed ||= state === 'failed';
  reporter.onTestModuleEnd({
    moduleId: path.resolve(f), state: () => state,
    children: { allTests: () => Object.entries(cases ?? {}).map(([fullName, s]) => ({ fullName, result: () => ({ state: s }) })) },
    diagnostic: () => ({ environmentSetupDuration: 0, prepareDuration: 0, setupDuration: 0, collectDuration: 0, duration: 1 }),
  });
}
reporter.onTestRunEnd();
writeFileSync(at('calls.json'), JSON.stringify([...calls, { step: process.env.STEP, named, opts, ran }]));
process.exitCode = failed ? 1 : 0;
`);
      const runJob = (o: { shard: string; event: string; reach?: string; held?: string[]; world?: Record<string, Attempt[]>; unrun?: string }): { red: boolean; calls: Call[] } => {
        const sim = mkdtempSync(path.join(dir, 'job-'));
        writeFileSync(path.join(sim, 'calls.json'), '[]');
        writeFileSync(path.join(sim, 'sim.json'), JSON.stringify({ suite, world: o.world ?? {} }));
        writeFileSync(path.join(sim, 'held.json'), JSON.stringify((o.held ?? []).map((f) => (
          { file: `pwa/${f}`, issue: '#3589', added: '2026-12-20', expires: '2026-12-30', reason: 'x' }))));
        const [shard = '', total = ''] = o.shard.split('/');
        const known = new Map([['env.CCRC_LEG', 'run'], ['github.event_name', o.event], ['matrix.shard', shard], ['matrix.total', total],
          ['runner.temp', sim], ['steps.reach.outputs.skip', o.reach ?? '']]);
        const fill = (text: string): string => text.replace(/\$\{\{\s*(.*?)\s*\}\}/g, (_, e: string) => known.get(e) ?? '');
        let red = false;
        const due = (step: Step): boolean => {
          const terms = (step.if ?? '').replace(/^\$\{\{|\}\}$/g, '').split('&&').map((t) => t.trim()).filter(Boolean);
          return (!red || terms.includes('!cancelled()')) && terms.filter((t) => t !== '!cancelled()').every((t) => {
            const among = /^contains\(fromJSON\('(.*)'\), (\S+)\)$/.exec(t);
            if (among) return (JSON.parse(among[1] ?? '') as string[]).includes(known.get(among[2] ?? '') ?? '');
            const is = /^(\S+) (==|!=) '(.*)'$/.exec(t);
            expect(is, `a condition this runner can read: ${t}`).not.toBeNull();
            return ((known.get(is?.[1] ?? '') ?? '') === is?.[3]) === (is?.[2] === '==');
          });
        };
        for (const step of steps.slice(steps.findIndex((s) => s.run?.includes('retry.mjs quarantine ')))) {
          if (!step.run || step.name === o.unrun || !due(step)) continue;
          const out = path.join(sim, 'output');
          writeFileSync(out, '');
          const script = fill(step.run).replaceAll('./node_modules/.bin/vitest', `node --experimental-strip-types --no-warnings ${path.join(dir, 'vitest.mjs')}`)
            .replace(/retry\.mjs (quarantine|plan) /g, `retry.mjs $1 --today 2026-12-23 --quarantine ${path.join(sim, 'held.json')} `);
          const env = Object.entries({ ...step.env, SIM: sim, STEP: step.name ?? '', CCRC_LEG: 'run', RUNNER_TEMP: sim, GITHUB_OUTPUT: out });
          const r = spawnSync('env', ['-u', 'GITHUB_STEP_SUMMARY', ...env.map(([k, v]) => `${k}=${fill(String(v))}`), 'bash', '-e', '-c', script],
            { cwd: path.join(repo, step['working-directory'] ?? '.'), encoding: 'utf8' });
          for (const m of readFileSync(out, 'utf8').matchAll(/^([\w-]+)=(.*)$/gm)) known.set(`steps.${step.id ?? ''}.outputs.${m[1] ?? ''}`, m[2] ?? '');
          const failed = r.status !== 0 && step['continue-on-error'] !== true;
          known.set(`steps.${step.id ?? ''}.outcome`, r.status === 0 ? 'success' : 'failure');
          red ||= failed;
        }
        return { red, calls: JSON.parse(readFileSync(path.join(sim, 'calls.json'), 'utf8')) as Call[] };
      };

      const { shard: matrix, total } = strategy.matrix;
      expect(matrix, 'the job runs shards 1/n to n/n').toEqual(Array.from({ length: total.at(0) ?? 0 }, (_, k) => k + 1));
      // Every shard's steps put together: which step runs which file.
      const places = (held: string[]): { step: string; file: string }[] => matrix.flatMap((k) => (
        runJob({ shard: `${k}/${matrix.length}`, event: 'merge_group', held }).calls.flatMap((c) => c.ran.map((f) => ({ step: c.step, file: f })))));
      const at = (placed: { step: string; file: string }[], step: string): string[] => placed.filter((p) => p.step === step).map((p) => p.file).sort();

      const file = 'browser/programme-runs-tab.browser.test.ts';
      const plain = places([]);
      expect(plain.map((p) => p.file).sort(), 'each browser file has one place').toEqual(suite);
      expect(plain.filter((p) => p.file === file).map((p) => p.step), 'and the Runs & claims file has it in the Timing step').toEqual(['Timing']);
      const listed = (JSON.parse(readFileSync(path.join(repo, 'pwa/browser/timing-files.json'), 'utf8')) as { file: string }[]).map((e) => e.file.replace('pwa/', '')).sort();
      expect(at(plain, 'Timing')).toEqual(listed);

      // Quarantined files, more than one so that a second deal would lose some; then a listed file among them.
      const ordinary = suite.filter((f) => !listed.includes(f)).slice(0, 3);
      for (const held of [ordinary, [...ordinary, file].sort()]) {
        const placed = places(held);
        expect(placed.map((p) => p.file).sort(), 'each browser file still has one place').toEqual(suite);
        expect(at(placed, 'Quarantined files'), 'a quarantined file has it in the Quarantined step').toEqual(held);
        expect(at(placed, 'Timing')).toEqual(listed.filter((f) => !held.includes(f)));
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);

  // @promise TBD-browser-fail
  it.fails('a listed browser file that fails reds its job and is not retried, on a pull request or in the queue', () => {
    type Attempt = { state: string; cases?: Record<string, string> };
    type Call = { step: string; named: string[]; opts: Record<string, string[]>; ran: string[] };
    type Step = { name?: string; id?: string; if?: string; env?: Record<string, string>; run?: string; 'working-directory'?: string; 'continue-on-error'?: boolean };
    const repo = path.resolve(__dirname, '../..');
    const { jobs } = parse(readFileSync(path.join(repo, '.github/workflows/ci.yml'), 'utf8')) as { jobs: { 'browser-pwa': { steps: Step[] } } };
    const { steps } = jobs['browser-pwa'];
    const suite = readdirSync(path.join(repo, 'pwa/browser'), { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.browser\.test\.tsx?$/.test(f)).map((f) => `browser/${f}`).sort();
    const dir = mkdtempSync(path.join(tmpdir(), 'ccrc-browser-timing-fail-'));
    try {
      writeFileSync(path.join(dir, 'vitest.mjs'), `
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const at = (name) => path.join(process.env.SIM, name);
const { suite, world } = JSON.parse(readFileSync(at('sim.json'), 'utf8'));
const calls = JSON.parse(readFileSync(at('calls.json'), 'utf8'));
const valued = ['--config', '--exclude', '--shard', '--maxWorkers', '--reporter'];
const args = process.argv.slice(3).flatMap((a) => (valued.includes(a.split('=')[0]) && a.includes('=') ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a]));
const opts = {};
const named = [];
for (let i = 0; i < args.length; i++) {
  if (valued.includes(args[i])) (opts[args[i]] ??= []).push(args[++i]);
  else if (args[i].startsWith('--')) opts[args[i]] = [];
  else named.push(args[i]);
}
const found = suite.filter((f) => !(opts['--exclude'] ?? []).includes(f) && (named.length === 0 || named.some((n) => f.includes(n))));
const [index, count] = (opts['--shard']?.[0] ?? '1/1').split('/').map(Number);
const ran = count === 1 ? found : (await import(pathToFileURL(path.resolve('browser/slowFirst.ts')).href)).balancedShard(found, index, count, (f) => f);
const { default: Reporter } = await import(pathToFileURL(path.resolve(opts['--reporter'].find((r) => r.endsWith('.mjs')))).href);
const reporter = new Reporter();
let failed = ran.length === 0 && !('--passWithNoTests' in opts);
for (const f of ran) {
  const attempts = world[f] ?? [{ state: 'passed' }];
  const { state, cases } = attempts[Math.min(calls.filter((c) => c.ran.includes(f)).length, attempts.length - 1)];
  if (state === 'none') continue;
  failed ||= state === 'failed';
  reporter.onTestModuleEnd({
    moduleId: path.resolve(f), state: () => state,
    children: { allTests: () => Object.entries(cases ?? {}).map(([fullName, s]) => ({ fullName, result: () => ({ state: s }) })) },
    diagnostic: () => ({ environmentSetupDuration: 0, prepareDuration: 0, setupDuration: 0, collectDuration: 0, duration: 1 }),
  });
}
reporter.onTestRunEnd();
writeFileSync(at('calls.json'), JSON.stringify([...calls, { step: process.env.STEP, named, opts, ran }]));
process.exitCode = failed ? 1 : 0;
`);
      const runJob = (o: { shard: string; event: string; reach?: string; held?: string[]; world?: Record<string, Attempt[]>; unrun?: string }): { red: boolean; calls: Call[] } => {
        const sim = mkdtempSync(path.join(dir, 'job-'));
        writeFileSync(path.join(sim, 'calls.json'), '[]');
        writeFileSync(path.join(sim, 'sim.json'), JSON.stringify({ suite, world: o.world ?? {} }));
        writeFileSync(path.join(sim, 'held.json'), JSON.stringify((o.held ?? []).map((f) => (
          { file: `pwa/${f}`, issue: '#3589', added: '2026-12-20', expires: '2026-12-30', reason: 'x' }))));
        const [shard = '', total = ''] = o.shard.split('/');
        const known = new Map([['env.CCRC_LEG', 'run'], ['github.event_name', o.event], ['matrix.shard', shard], ['matrix.total', total],
          ['runner.temp', sim], ['steps.reach.outputs.skip', o.reach ?? '']]);
        const fill = (text: string): string => text.replace(/\$\{\{\s*(.*?)\s*\}\}/g, (_, e: string) => known.get(e) ?? '');
        let red = false;
        const due = (step: Step): boolean => {
          const terms = (step.if ?? '').replace(/^\$\{\{|\}\}$/g, '').split('&&').map((t) => t.trim()).filter(Boolean);
          return (!red || terms.includes('!cancelled()')) && terms.filter((t) => t !== '!cancelled()').every((t) => {
            const among = /^contains\(fromJSON\('(.*)'\), (\S+)\)$/.exec(t);
            if (among) return (JSON.parse(among[1] ?? '') as string[]).includes(known.get(among[2] ?? '') ?? '');
            const is = /^(\S+) (==|!=) '(.*)'$/.exec(t);
            expect(is, `a condition this runner can read: ${t}`).not.toBeNull();
            return ((known.get(is?.[1] ?? '') ?? '') === is?.[3]) === (is?.[2] === '==');
          });
        };
        for (const step of steps.slice(steps.findIndex((s) => s.run?.includes('retry.mjs quarantine ')))) {
          if (!step.run || step.name === o.unrun || !due(step)) continue;
          const out = path.join(sim, 'output');
          writeFileSync(out, '');
          const script = fill(step.run).replaceAll('./node_modules/.bin/vitest', `node --experimental-strip-types --no-warnings ${path.join(dir, 'vitest.mjs')}`)
            .replace(/retry\.mjs (quarantine|plan) /g, `retry.mjs $1 --today 2026-12-23 --quarantine ${path.join(sim, 'held.json')} `);
          const env = Object.entries({ ...step.env, SIM: sim, STEP: step.name ?? '', CCRC_LEG: 'run', RUNNER_TEMP: sim, GITHUB_OUTPUT: out });
          const r = spawnSync('env', ['-u', 'GITHUB_STEP_SUMMARY', ...env.map(([k, v]) => `${k}=${fill(String(v))}`), 'bash', '-e', '-c', script],
            { cwd: path.join(repo, step['working-directory'] ?? '.'), encoding: 'utf8' });
          for (const m of readFileSync(out, 'utf8').matchAll(/^([\w-]+)=(.*)$/gm)) known.set(`steps.${step.id ?? ''}.outputs.${m[1] ?? ''}`, m[2] ?? '');
          const failed = r.status !== 0 && step['continue-on-error'] !== true;
          known.set(`steps.${step.id ?? ''}.outcome`, r.status === 0 ? 'success' : 'failure');
          red ||= failed;
        }
        return { red, calls: JSON.parse(readFileSync(path.join(sim, 'calls.json'), 'utf8')) as Call[] };
      };

      const file = 'browser/programme-runs-tab.browser.test.ts';
      const wide = 'the Runs & claims tab with 200 runs at 1280px > mounts, opens Finished and draws each Show more inside its budget, with no long task';
      const narrow = 'the Runs & claims tab with 200 runs at 390px > mounts, opens Finished and draws each Show more inside its budget, with no long task';
      const other = 'Show more with the keyboard, past the page boundaries > keeps the focus on Show more while a page reads, says what each press added, and ends on the first new row';
      const passing = { [wide]: 'passed', [narrow]: 'passed', [other]: 'passed' };
      const stepsOf = (calls: Call[], f: string): string[] => calls.filter((c) => c.ran.includes(f)).map((c) => c.step);
      // The shard that runs the file.
      const shard = ['1/5', '2/5', '3/5', '4/5', '5/5'].find((s) => stepsOf(runJob({ shard: s, event: 'merge_group' }).calls, file).length > 0) ?? '';

      // Control: an ordinary file of that shard that fails once is retried in the queue, where its second attempt clears the job.
      const ordinary = runJob({ shard, event: 'merge_group' }).calls.at(0)?.ran.find((f) => f !== file) ?? '';
      const flake = { [ordinary]: [{ state: 'failed' }, { state: 'passed' }], [file]: [{ state: 'passed', cases: passing }] };
      const retried = runJob({ shard, event: 'merge_group', world: flake });
      expect(retried.red, 'an ordinary failure that passes on its retry').toBe(false);
      expect(stepsOf(retried.calls, ordinary)).toEqual(['Test', 'Retry failed files once']);

      // The listed file fails, in a timing case or in another of its cases. A second attempt would pass, and there is none.
      for (const event of ['merge_group', 'pull_request']) {
        for (const failing of [narrow, other]) {
          const world = { [file]: [{ state: 'failed', cases: { ...passing, [failing]: 'failed' } }, { state: 'passed', cases: passing }] };
          const { red, calls } = runJob({ shard, event, world });
          expect(red, `${event}: the job is red when this case fails: ${failing}`).toBe(true);
          expect(stepsOf(calls, file), `${event}: the file ran once, in the Timing step`).toEqual(['Timing']);
        }
      }

      // Nor would the queue's retry plan name it, were it to fail beside other files.
      const pwa = path.join(repo, 'pwa');
      writeFileSync(path.join(dir, 'times.json'), JSON.stringify({ testResults: suite.map((f) => (
        { name: path.join(pwa, f), startTime: 0, endTime: 1, wallMs: 1, state: f === file ? 'fail' : 'pass' })) }));
      const plan = spawnSync('env', ['-u', 'GITHUB_OUTPUT', '-u', 'GITHUB_STEP_SUMMARY', 'node', '../.github/ci/retry.mjs', 'plan', '--package', 'browser',
        '--event', 'merge_group', '--exit', '1', '--results', path.join(dir, 'times.json')], { cwd: pwa, encoding: 'utf8' });
      expect(/^retry=(.*)$/m.exec(plan.stdout)?.[1], 'no retry of a listed file is planned').toBe('');
      expect(plan.status, 'and its failure is not lost').toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);

  // @promise TBD-browser-skip
  it.fails('a browser job whose listed file or named timing case did not run is red, and it is green when all of them passed', () => {
    type Attempt = { state: string; cases?: Record<string, string> };
    type Call = { step: string; named: string[]; opts: Record<string, string[]>; ran: string[] };
    type Step = { name?: string; id?: string; if?: string; env?: Record<string, string>; run?: string; 'working-directory'?: string; 'continue-on-error'?: boolean };
    const repo = path.resolve(__dirname, '../..');
    const { jobs } = parse(readFileSync(path.join(repo, '.github/workflows/ci.yml'), 'utf8')) as { jobs: { 'browser-pwa': { steps: Step[] } } };
    const { steps } = jobs['browser-pwa'];
    const suite = readdirSync(path.join(repo, 'pwa/browser'), { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.browser\.test\.tsx?$/.test(f)).map((f) => `browser/${f}`).sort();
    const dir = mkdtempSync(path.join(tmpdir(), 'ccrc-browser-timing-skip-'));
    try {
      writeFileSync(path.join(dir, 'vitest.mjs'), `
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const at = (name) => path.join(process.env.SIM, name);
const { suite, world } = JSON.parse(readFileSync(at('sim.json'), 'utf8'));
const calls = JSON.parse(readFileSync(at('calls.json'), 'utf8'));
const valued = ['--config', '--exclude', '--shard', '--maxWorkers', '--reporter'];
const args = process.argv.slice(3).flatMap((a) => (valued.includes(a.split('=')[0]) && a.includes('=') ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a]));
const opts = {};
const named = [];
for (let i = 0; i < args.length; i++) {
  if (valued.includes(args[i])) (opts[args[i]] ??= []).push(args[++i]);
  else if (args[i].startsWith('--')) opts[args[i]] = [];
  else named.push(args[i]);
}
const found = suite.filter((f) => !(opts['--exclude'] ?? []).includes(f) && (named.length === 0 || named.some((n) => f.includes(n))));
const [index, count] = (opts['--shard']?.[0] ?? '1/1').split('/').map(Number);
const ran = count === 1 ? found : (await import(pathToFileURL(path.resolve('browser/slowFirst.ts')).href)).balancedShard(found, index, count, (f) => f);
const { default: Reporter } = await import(pathToFileURL(path.resolve(opts['--reporter'].find((r) => r.endsWith('.mjs')))).href);
const reporter = new Reporter();
let failed = ran.length === 0 && !('--passWithNoTests' in opts);
for (const f of ran) {
  const attempts = world[f] ?? [{ state: 'passed' }];
  const { state, cases } = attempts[Math.min(calls.filter((c) => c.ran.includes(f)).length, attempts.length - 1)];
  if (state === 'none') continue;
  failed ||= state === 'failed';
  reporter.onTestModuleEnd({
    moduleId: path.resolve(f), state: () => state,
    children: { allTests: () => Object.entries(cases ?? {}).map(([fullName, s]) => ({ fullName, result: () => ({ state: s }) })) },
    diagnostic: () => ({ environmentSetupDuration: 0, prepareDuration: 0, setupDuration: 0, collectDuration: 0, duration: 1 }),
  });
}
reporter.onTestRunEnd();
writeFileSync(at('calls.json'), JSON.stringify([...calls, { step: process.env.STEP, named, opts, ran }]));
process.exitCode = failed ? 1 : 0;
`);
      const runJob = (o: { shard: string; event: string; reach?: string; held?: string[]; world?: Record<string, Attempt[]>; unrun?: string }): { red: boolean; calls: Call[] } => {
        const sim = mkdtempSync(path.join(dir, 'job-'));
        writeFileSync(path.join(sim, 'calls.json'), '[]');
        writeFileSync(path.join(sim, 'sim.json'), JSON.stringify({ suite, world: o.world ?? {} }));
        writeFileSync(path.join(sim, 'held.json'), JSON.stringify((o.held ?? []).map((f) => (
          { file: `pwa/${f}`, issue: '#3589', added: '2026-12-20', expires: '2026-12-30', reason: 'x' }))));
        const [shard = '', total = ''] = o.shard.split('/');
        const known = new Map([['env.CCRC_LEG', 'run'], ['github.event_name', o.event], ['matrix.shard', shard], ['matrix.total', total],
          ['runner.temp', sim], ['steps.reach.outputs.skip', o.reach ?? '']]);
        const fill = (text: string): string => text.replace(/\$\{\{\s*(.*?)\s*\}\}/g, (_, e: string) => known.get(e) ?? '');
        let red = false;
        const due = (step: Step): boolean => {
          const terms = (step.if ?? '').replace(/^\$\{\{|\}\}$/g, '').split('&&').map((t) => t.trim()).filter(Boolean);
          return (!red || terms.includes('!cancelled()')) && terms.filter((t) => t !== '!cancelled()').every((t) => {
            const among = /^contains\(fromJSON\('(.*)'\), (\S+)\)$/.exec(t);
            if (among) return (JSON.parse(among[1] ?? '') as string[]).includes(known.get(among[2] ?? '') ?? '');
            const is = /^(\S+) (==|!=) '(.*)'$/.exec(t);
            expect(is, `a condition this runner can read: ${t}`).not.toBeNull();
            return ((known.get(is?.[1] ?? '') ?? '') === is?.[3]) === (is?.[2] === '==');
          });
        };
        for (const step of steps.slice(steps.findIndex((s) => s.run?.includes('retry.mjs quarantine ')))) {
          if (!step.run || step.name === o.unrun || !due(step)) continue;
          const out = path.join(sim, 'output');
          writeFileSync(out, '');
          const script = fill(step.run).replaceAll('./node_modules/.bin/vitest', `node --experimental-strip-types --no-warnings ${path.join(dir, 'vitest.mjs')}`)
            .replace(/retry\.mjs (quarantine|plan) /g, `retry.mjs $1 --today 2026-12-23 --quarantine ${path.join(sim, 'held.json')} `);
          const env = Object.entries({ ...step.env, SIM: sim, STEP: step.name ?? '', CCRC_LEG: 'run', RUNNER_TEMP: sim, GITHUB_OUTPUT: out });
          const r = spawnSync('env', ['-u', 'GITHUB_STEP_SUMMARY', ...env.map(([k, v]) => `${k}=${fill(String(v))}`), 'bash', '-e', '-c', script],
            { cwd: path.join(repo, step['working-directory'] ?? '.'), encoding: 'utf8' });
          for (const m of readFileSync(out, 'utf8').matchAll(/^([\w-]+)=(.*)$/gm)) known.set(`steps.${step.id ?? ''}.outputs.${m[1] ?? ''}`, m[2] ?? '');
          const failed = r.status !== 0 && step['continue-on-error'] !== true;
          known.set(`steps.${step.id ?? ''}.outcome`, r.status === 0 ? 'success' : 'failure');
          red ||= failed;
        }
        return { red, calls: JSON.parse(readFileSync(path.join(sim, 'calls.json'), 'utf8')) as Call[] };
      };

      const file = 'browser/programme-runs-tab.browser.test.ts';
      const wide = 'the Runs & claims tab with 200 runs at 1280px > mounts, opens Finished and draws each Show more inside its budget, with no long task';
      const narrow = 'the Runs & claims tab with 200 runs at 390px > mounts, opens Finished and draws each Show more inside its budget, with no long task';
      const other = { 'Show more with the keyboard, past the page boundaries > keeps the focus on Show more while a page reads, says what each press added, and ends on the first new row': 'passed' };
      const passed = { state: 'passed', cases: { [wide]: 'passed', [narrow]: 'passed', ...other } };
      // The shard that runs the file.
      const shard = ['1/5', '2/5', '3/5', '4/5', '5/5'].find((s) => runJob({ shard: s, event: 'merge_group' }).calls.some((c) => c.ran.includes(file))) ?? '';
      for (const event of ['merge_group', 'pull_request']) {
        const red = (attempt: Attempt, unrun?: string): boolean => runJob({ shard, event, world: { [file]: [attempt] }, unrun }).red;
        expect(red(passed), `${event}: the file and both timing cases passed`).toBe(false);
        // vitest exits 0 on each of these, so nothing but the judge can say no.
        for (const name of [wide, narrow]) {
          expect(red({ ...passed, cases: { ...passed.cases, [name]: 'skipped' } }), `${event}: skipped: ${name}`).toBe(true);
          expect(red({ ...passed, cases: { [name]: 'passed', ...other } }), `${event}: the only timing case reported: ${name}`).toBe(true);
        }
        expect(red({ state: 'skipped', cases: { [wide]: 'skipped', [narrow]: 'skipped' } }), `${event}: the whole file was skipped`).toBe(true);
        expect(red({ state: 'none' }), `${event}: the file reports no result`).toBe(true);
        expect(red(passed, 'Timing'), `${event}: the Timing step did not run`).toBe(true);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);

  // @promise TBD-browser-listed
  it.fails('the browser timing list names the Runs & claims file with both of its timing cases, and only files that exist', () => {
    const repo = path.resolve(__dirname, '../..');
    const listPath = path.join(repo, 'pwa/browser/timing-files.json');
    expect(existsSync(listPath), 'pwa/browser/timing-files.json').toBe(true);
    type Entry = { file: string; cases: { pattern: string }[] };
    const list = JSON.parse(readFileSync(listPath, 'utf8')) as Entry[];
    const file = 'pwa/browser/programme-runs-tab.browser.test.ts';
    // The timing cases as the file itself names them, one for each width of its 200-run block.
    const block = /for \(const width of \[([\d, ]+)\] as const\) \{\s*describe\(`([^`]*)\$\{width\}px`, \(\) => \{\s*it\('([^']+)'/.exec(readFileSync(path.join(repo, file), 'utf8'));
    const timing = (block?.[1] ?? '').split(',').map((w) => `${block?.[2] ?? ''}${w.trim()}px > ${block?.[3] ?? ''}`);
    expect(timing).toEqual([1280, 390].map((w) => `the Runs & claims tab with 200 runs at ${w}px > mounts, opens Finished and draws each Show more inside its budget, with no long task`));
    const faults = (entries: Entry[]): string[] => [
      ...timing.filter((name) => !entries.some((e) => e.file === file && e.cases.some((c) => new RegExp(c.pattern).test(name)))).map((name) => `not listed: ${name}`),
      ...entries.filter((e) => !existsSync(path.join(repo, e.file))).map((e) => `no such file: ${e.file}`),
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
    expect(faults([...list, { file: 'pwa/browser/run-tally.browser.test.ts', cases: [] }])).toEqual(['names no case: pwa/browser/run-tally.browser.test.ts']);
  });
});
