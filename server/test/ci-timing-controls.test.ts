// Controls for issue #3589 (timing checks run alone; docs/superpowers/specs/2026-12-23-ci-timing-isolation-design.md).
// They pin what the shard planner, the quarantine split, the retry plan, the `test (server)` verdict and the file-times
// reporter do with NO timing list, so the mechanism that reads one can be shown to change nothing until the list exists.
// The guards of the mechanism itself are in ci-timing.test.ts.
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { planShards, toMatrix } from '../../.github/ci/shards.mjs';
import { quarantinedFiles } from '../../.github/ci/quarantine.mjs';
import { mkTmp } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SERVER = path.join(REPO, 'server');
const tool = (name: string): string => path.join(REPO, '.github', 'ci', name);

/** Eight fixture files, one of them held in quarantine: file -> its recorded milliseconds. */
const HELD = 'server/test/fx-held.test.ts';
const DURATIONS: Record<string, number> = {
  'server/test/fx-a.test.ts': 90_000,
  [HELD]: 200_000,
  'server/test/fx-c.test.ts': 30_000,
  'server/test/fx-d.test.ts': 120_000,
  'server/test/fx-e.test.ts': 50_000,
  'server/test/fx-f.test.ts': 70_000,
  'server/test/fx-g.test.ts': 10_000,
  'server/test/fx-h.test.ts': 40_000,
};
const FILES = Object.keys(DURATIONS);
const PROFILE = { targetMs: 100_000, min: 1, max: 6, workers: 2, defaultMs: 50_000 };
const SOLO = { solo: new Set([HELD]) };
const ENTRY = { file: HELD, issue: '#1', added: '2026-12-14', expires: '2026-12-28', reason: 'a fixture' };
const names = (...letters: string[]): string[] => letters.map((x) => (x === 'held' ? HELD : `server/test/fx-${x}.test.ts`));

/** Runs one of the CI scripts with nothing of this run's environment but PATH and what is given. */
function run(script: string, args: string[], cwd: string, env: Record<string, string> = {}): { status: number | null; out: Record<string, string>; stdout: string; stderr: string } {
  const output = path.join(mkTmp('ccrc-ci-controls-out-'), 'output');
  writeFileSync(output, '');
  const r = spawnSync(process.execPath, [script, ...args], {
    cwd, encoding: 'utf8', timeout: 30_000, env: { PATH: process.env.PATH ?? '', GITHUB_OUTPUT: output, ...env },
  });
  const out = Object.fromEntries(readFileSync(output, 'utf8').split('\n').filter(Boolean).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  return { status: r.status, out, stdout: r.stdout, stderr: r.stderr };
}

function writeJson(dir: string, name: string, value: unknown): string {
  const file = path.join(dir, name);
  writeFileSync(file, JSON.stringify(value));
  return file;
}

/** The shard's split on `today`: its outputs, and the list its Test step is left with. `shard` is a plan's `i/n`. */
function split(files: string, today: string, shard?: string): { out: Record<string, string>; test: string[] } {
  const dir = mkTmp('ccrc-ci-controls-split-');
  const runOut = path.join(dir, 'tests.txt');
  const r = run(tool('retry.mjs'), ['quarantine', '--package', 'server', '--files', files, '--run-out', runOut,
    '--today', today, '--quarantine', writeJson(dir, 'list.json', [ENTRY]), ...(shard ? ['--shard', shard] : [])], SERVER);
  expect(r.status, r.stderr).toBe(0);
  return { out: r.out, test: readFileSync(runOut, 'utf8').split('\n').filter(Boolean) };
}

describe('the planner with recorded durations', () => {
  it('packs the longest file first onto the least loaded shard', () => {
    expect(planShards(FILES, DURATIONS, PROFILE).map((s) => [s.index, s.total, s.vitestShard, s.files])).toEqual([
      [1, 4, null, names('held')],
      [2, 4, null, names('d', 'c')],
      [3, 4, null, names('a', 'h')],
      [4, 4, null, names('f', 'e', 'g')],
    ]);
  });

  it('charges a quarantined file its time on every worker, which adds a shard and keeps every file once', () => {
    const plan = planShards(FILES, DURATIONS, PROFILE, SOLO);
    expect(plan.map((s) => s.files)).toEqual([names('held'), names('d'), names('a', 'g'), names('f', 'c'), names('e', 'h')]);
    expect(plan.flatMap((s) => s.files).sort()).toEqual([...FILES].sort());
  });
});

describe('the planner with no durations', () => {
  it('hands every shard the whole list and vitest\'s i/n, and counts a quarantined file on every worker', () => {
    expect(planShards(FILES, null, PROFILE).map((s) => [s.files, s.vitestShard])).toEqual([[FILES, '1/2'], [FILES, '2/2']]);
    expect(planShards(FILES, null, PROFILE, SOLO).map((s) => [s.files, s.vitestShard])).toEqual([[FILES, '1/3'], [FILES, '2/3'], [FILES, '3/3']]);
  });

  // The timing mechanism changes two things with no list. This is the first: before it, every shard's split named the
  // held file and the Quarantine step's own `--shard` partitioned it. The second is the day: the planners and a shard's
  // split and report now read the quarantine list on the day `select` decided, not each on its own clock
  // (ci-timing.test.ts holds that).
  it('one shard\'s split names the quarantined file, and every shard keeps the whole Test list for vitest\'s --shard', () => {
    const rows = toMatrix(planShards(FILES, null, PROFILE, SOLO)).include;
    expect(rows.map((m) => m.vitest_shard)).toEqual(['1/3', '2/3', '3/3']);
    for (const m of rows) {
      const r = split(m.files, '2026-12-23', m.vitest_shard);
      expect(r.out, `shard ${m.shard}`).toEqual(m.shard === 1
        ? { files: 'test/fx-held.test.ts', timing: '', exclude: '--exclude test/fx-held.test.ts' }
        : { files: '', timing: '', exclude: '' });
      expect(r.test, `shard ${m.shard}`).toEqual(names('a', 'c', 'd', 'e', 'f', 'g', 'h').map((f) => f.replace('server/', '')));
    }
  });
});

describe('the matrix', () => {
  it('carries shard, total, files, vitest_shard and workers, and nothing else', () => {
    expect(toMatrix([
      { index: 1, total: 2, files: names('held', 'a'), vitestShard: null, workers: 2 },
      { index: 2, total: 2, files: names('c'), vitestShard: '2/2', workers: 4 },
    ])).toEqual({ include: [
      { shard: 1, total: 2, files: 'test/fx-held.test.ts test/fx-a.test.ts', vitest_shard: '', workers: 2 },
      { shard: 2, total: 2, files: 'test/fx-c.test.ts', vitest_shard: '2/2', workers: 4 },
    ] });
  });
});

describe('the quarantine split of a packed shard', () => {
  const list = 'test/fx-a.test.ts test/fx-held.test.ts test/fx-c.test.ts';

  it('holds a file out of the Test list through its expiry day, and puts it back the day after', () => {
    expect(split(list, '2026-12-28')).toEqual({
      out: { files: 'test/fx-held.test.ts', timing: '', exclude: '--exclude test/fx-held.test.ts' },
      test: ['test/fx-a.test.ts', 'test/fx-c.test.ts'],
    });
    expect(split(list, '2026-12-29')).toEqual({ out: { files: '', timing: '', exclude: '' }, test: list.split(' ') });
  });

  it('the planners read the same list by the same rule, and throw on one that does not parse', () => {
    const dir = mkTmp('ccrc-ci-controls-reader-');
    expect(quarantinedFiles(dir, '2026-12-28')).toEqual(new Set());
    const ci = path.join(dir, '.github', 'ci');
    mkdirSync(ci, { recursive: true });
    writeJson(ci, 'quarantine.json', [ENTRY]);
    expect(quarantinedFiles(dir, '2026-12-28')).toEqual(new Set([HELD]));
    expect(quarantinedFiles(dir, '2026-12-29')).toEqual(new Set());
    writeFileSync(path.join(ci, 'quarantine.json'), '[{');
    expect(() => quarantinedFiles(dir, '2026-12-28')).toThrow(SyntaxError);
  });
});

describe('the retry plan', () => {
  /** `plan` over a Test report of eight passing files and `extra`, with a failing quarantined.json beside it. */
  function plan(event: string, exit: string, extra: Array<[string, string]> = []): ReturnType<typeof run> {
    const dir = mkTmp('ccrc-ci-controls-plan-');
    const report = (rows: Array<[string, string]>): unknown => ({ testResults: rows.map(([f, state]) => ({ name: path.join(SERVER, f), state, wallMs: 1 })) });
    writeJson(dir, 'quarantined.json', report([['test/fx-held.test.ts', 'fail']]));
    const passing = Array.from({ length: 8 }, (_, i): [string, string] => [`test/fx-p${i}.test.ts`, 'pass']);
    return run(tool('retry.mjs'), ['plan', '--package', 'server', '--event', event, '--exit', exit,
      '--results', writeJson(dir, 'times.json', report([...passing, ...extra])),
      '--quarantine', writeJson(dir, 'list.json', []), '--today', '2026-12-23'], SERVER);
  }

  it('reads the Test step\'s report alone: a failure recorded beside it changes nothing', () => {
    for (const event of ['merge_group', 'pull_request']) {
      const r = plan(event, '0');
      expect(r.out, event).toEqual({ verdict: 'green', retry: '' });
      expect(r.status, r.stderr).toBe(0);
    }
  });

  it('retries a failed Test file once in the queue, and is red at once on a pull request', () => {
    const queue = plan('merge_group', '1', [['test/fx-x.test.ts', 'fail']]);
    expect([queue.status, queue.out]).toEqual([0, { verdict: 'retry', retry: 'test/fx-x.test.ts' }]);
    const pr = plan('pull_request', '1', [['test/fx-x.test.ts', 'fail']]);
    expect([pr.status, pr.out]).toEqual([1, { verdict: 'red', retry: '' }]);
  });
});

describe('`test (server)`', () => {
  const verdict = (shards: string, tests: string, event: string): number | null => run(tool('verdict.mjs'), ['server'], REPO, {
    SELECT_RESULT: 'success', TYPECHECK_RESULT: 'success', SHARDS_RESULT: shards, TESTS: tests, COUNT: '3', EVENT: event,
  }).status;

  it('refuses a shard run that failed, was cancelled, was skipped or never reported, and passes one that succeeded', () => {
    for (const tests of ['selected', 'full']) {
      for (const event of ['pull_request', 'merge_group']) {
        for (const shards of ['failure', 'cancelled', 'skipped', '']) expect(verdict(shards, tests, event), `${tests} ${event} "${shards}"`).toBe(1);
        expect(verdict('success', tests, event), `${tests} ${event} success`).toBe(0);
      }
    }
  });

  it('takes the shards\' result from the server-shard job', () => {
    const yml = readFileSync(path.join(REPO, '.github', 'workflows', 'ci.yml'), 'utf8');
    const server = yml.slice(yml.indexOf('\n  server:\n'), yml.indexOf('\n  test:\n'));
    expect(server.match(/^ +SHARDS_RESULT: .*$/gm)).toEqual(['          SHARDS_RESULT: ${{ needs.server-shard.result }}']);
  });
});

describe('the file-times reporter', () => {
  it('records one state for each file and none for its cases, so a skipped case in a passing file is not seen', () => {
    const dir = mkTmp('ccrc-ci-controls-reporter-');
    mkdirSync(path.join(dir, 'test'));
    const fixture = (name: string, body: string): void => writeFileSync(path.join(dir, 'test', name), `import { it, expect } from 'vitest';\n${body}\n`);
    fixture('failing.test.ts', "it('fails', () => { expect(1).toBe(2); });");
    fixture('mixed.test.ts', "it('passes', () => { expect(1).toBe(1); });\nit.skip('skipped', () => {});");
    fixture('skipped.test.ts', "it.skip('skipped', () => {});");
    const out = path.join(dir, 'times.json');
    const env: NodeJS.ProcessEnv = { ...process.env, CCRC_FILE_TIMES_OUT: out };
    const r = spawnSyncGroup(process.execPath, [path.join(SERVER, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--root', dir, `--reporter=${tool('file-times-reporter.mjs')}`],
      { cwd: dir, encoding: 'utf8', timeout: 45_000, env });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(1);
    const rows = (JSON.parse(readFileSync(out, 'utf8')) as { testResults: Array<Record<string, unknown> & { name: string }> }).testResults;
    expect(rows.map((t) => [path.basename(t.name), t.state])).toEqual([['failing.test.ts', 'fail'], ['mixed.test.ts', 'pass'], ['skipped.test.ts', 'skip']]);
    for (const row of rows) expect(Object.keys(row).sort(), row.name).toEqual(['endTime', 'name', 'startTime', 'state', 'wallMs']);
  }, 60_000);
});
