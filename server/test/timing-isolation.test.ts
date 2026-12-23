// Timing checks run alone (issue #3589; docs/superpowers/specs/2026-12-23-ci-timing-isolation-design.md). The six scenarios
// read the real list, server/test/timing-files.json, and drive the real planners, split, judge and verdict as CI does.
// Each states what is true of a run before it reads the list, so each fails for its own reason while nothing is built.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { fileState } from '../../.github/ci/file-times-reporter.mjs';
import { PROFILES } from '../../.github/ci/shards.mjs';

describe('timing checks run alone', () => {
  // @promise OVD-S146
  it.fails('a listed timing file runs in the Timing step after Test, with one worker and no file parallelism, and in no Test step', () => {
    const repo = path.resolve(__dirname, '../..');
    const yml = readFileSync(path.join(repo, '.github/workflows/ci.yml'), 'utf8').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    const shard = yml.slice(yml.indexOf('\n  server-shard:\n'), yml.indexOf('\n  server-typecheck:\n'));
    const steps = shard.split(/\n {6}- /).slice(1);
    const names = steps.map((s) => /^name: (.*)$/m.exec(s)?.[1] ?? '');
    expect(names, 'the shard has a Timing step').toContain('Timing');
    expect(names.indexOf('Timing')).toBeGreaterThan(names.indexOf('Test'));
    const step = steps.at(names.indexOf('Timing')) ?? '';
    expect(step.match(/vitest run/g), 'one vitest run').toHaveLength(1);
    expect(step).toMatch(/--maxWorkers=1(?!\d)/);
    expect(step).toContain('--no-file-parallelism');
    expect(step, 'an explicit list, never a vitest shard').not.toContain('--shard');
    expect(step).not.toMatch(/--retry/);
    // The list it runs is written from the split's own timing output, and nothing but an empty output or a cancel skips it.
    const splitting = steps.filter((s) => s.includes('retry.mjs quarantine ')).join('\n');
    const due = `steps.${/^ *id: (\S+)$/m.exec(splitting)?.[1] ?? ''}.outputs.timing`;
    const given = [...step.matchAll(/^ *(\w+): \$\{\{ *(\S+) *\}\}$/gm)].filter((m) => m[2] === due).map((m) => `"$${m[1]}"`);
    expect(given, `the Timing step reads ${due}`).toHaveLength(1);
    const lists = [...step.matchAll(/CCRC_TEST_LIST=(\S+)/g)].map((m) => m[1]);
    expect(lists, 'one list').toHaveLength(1);
    const writes = step.split('\n').filter((l) => l.includes(`> ${lists[0]}`));
    expect(writes, 'the step writes the list it runs').toHaveLength(1);
    expect(writes[0]).toContain(given[0]);
    const when = (/^ *if: (.*)$/m.exec(step)?.[1] ?? '').replace(/^\$\{\{|\}\}$/g, '').split('&&').map((t) => t.trim());
    expect(when.filter((t) => t !== '!cancelled()'), 'it runs whenever this shard has a timing file').toEqual([`${due} != ''`]);
    // A quarantined file is assigned to one shard explicitly, so its step must not partition its list again.
    expect(names).toContain('Quarantined files');
    expect(steps.at(names.indexOf('Quarantined files')), 'the Quarantine step runs its whole list').not.toContain('--shard');

    const list = JSON.parse(readFileSync(path.join(repo, 'server/test/timing-files.json'), 'utf8')) as { file: string }[];
    const timing = list.map((e) => e.file.replace('server/', ''));
    const dir = mkdtempSync(path.join(tmpdir(), 'ccrc-timing-alone-'));
    try {
      writeFileSync(path.join(dir, 'none.json'), '[]');
      const split = spawnSync('env', ['-u', 'GITHUB_OUTPUT', '-u', 'GITHUB_STEP_SUMMARY', 'node', '../.github/ci/retry.mjs', 'quarantine', '--package', 'server',
        '--files', ['test/ci-shards.test.ts', ...timing].join(' '), '--run-out', path.join(dir, 'run.txt'),
        '--quarantine', path.join(dir, 'none.json')], { cwd: path.join(repo, 'server'), encoding: 'utf8' });
      expect(split.status, split.stderr).toBe(0);
      expect((/^timing=(.*)$/m.exec(split.stdout)?.[1] ?? '').split(' ').sort()).toEqual([...timing].sort());
      expect(readFileSync(path.join(dir, 'run.txt'), 'utf8')).toBe('test/ci-shards.test.ts\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S147
  it.fails('every selected file has one initial assignment, with durations and with none, on a pull request and in a full run', () => {
    const repo = path.resolve(__dirname, '../..');
    const dir = mkdtempSync(path.join(tmpdir(), 'ccrc-timing-selection-'));
    try {
      const held = 'server/test/session-hook-atcmd-linear.test.ts';
      writeFileSync(path.join(dir, 'held.json'), JSON.stringify([{ file: held, issue: '#4947', added: '2026-12-14', expires: '2026-12-28', reason: 'x' }]));
      const live = (readdirSync(path.join(repo, 'server/test'), { recursive: true, encoding: 'utf8' }))
        .filter((f) => f.endsWith('.test.ts')).map((f) => `server/test/${f}`);
      const big = 'server/test/session-hook-gate-equivalence.test.ts';
      // Two and a half shards of a full run when it is charged alone, so three shards. Charged once, over two workers, it is two.
      const alone = 2.5 * (PROFILES.linuxFull?.targetMs ?? 0);
      writeFileSync(path.join(dir, 'times.json'), JSON.stringify(Object.fromEntries(live.map((f) => [f, f === big ? alone : 1]))));
      writeFileSync(path.join(dir, 'related.json'), JSON.stringify([{ file: path.join(repo, big) }, { file: path.join(repo, held) }]));
      writeFileSync(path.join(dir, 'untraced.json'), '[]');

      const matrixOf = (args: string[]): { files: string; vitest_shard: string; shard: number }[] => {
        const r = spawnSync('env', ['-u', 'GITHUB_OUTPUT', '-u', 'GITHUB_STEP_SUMMARY', 'node', ...args], { cwd: repo, encoding: 'utf8', maxBuffer: 64_000_000 });
        expect(r.status, r.stderr).toBe(0);
        const row = r.stdout.split('\n').find((l) => l.startsWith('{"include":') || l.startsWith('server_matrix={')) ?? '';
        return (JSON.parse(row.replace('server_matrix=', '')) as { include: { files: string; vitest_shard: string; shard: number }[] }).include;
      };
      // Each shard's three step lists. With no durations the shards share one Test list, which vitest's --shard partitions.
      const assigned = (rows: { files: string; vitest_shard: string; shard: number }[]): { all: string[]; timing: string[]; held: string[] } => {
        const lists = mkdtempSync(path.join(dir, 'lists-'));
        const tests: string[] = [];
        const timing: string[] = [];
        const kept: string[] = [];
        for (const row of rows) {
          const out = path.join(lists, `run-${row.shard}.txt`);
          const r = spawnSync('env', ['-u', 'GITHUB_OUTPUT', '-u', 'GITHUB_STEP_SUMMARY', 'node', '../.github/ci/retry.mjs', 'quarantine', '--package', 'server', '--files', row.files,
            '--run-out', out, '--today', '2026-12-23', '--quarantine', path.join(dir, 'held.json'),
            ...(row.vitest_shard ? ['--shard', row.vitest_shard] : [])], { cwd: path.join(repo, 'server'), encoding: 'utf8', maxBuffer: 64_000_000 });
          expect(r.status, r.stderr).toBe(0);
          timing.push(...(/^timing=(.*)$/m.exec(r.stdout)?.[1] ?? '').split(' ').filter(Boolean));
          kept.push(...(/^files=(.*)$/m.exec(r.stdout)?.[1] ?? '').split(' ').filter(Boolean));
          tests.push(readFileSync(out, 'utf8'));
        }
        if (rows.some((row) => row.vitest_shard)) {
          expect(rows.map((row) => row.vitest_shard).sort(), 'the shards are 1/n to n/n, each once').toEqual(rows.map((_, k) => `${k + 1}/${rows.length}`).sort());
          expect(tests.filter((text) => !text.trim()), 'no shard has an empty Test list').toEqual([]);
          expect(new Set(tests).size, 'every shard has the same Test list').toBe(1);
          tests.splice(1);
        }
        const ordinary = tests.flatMap((text) => text.split('\n').filter(Boolean));
        return { all: [...ordinary, ...timing, ...kept].sort(), timing: timing.sort(), held: kept };
      };

      const timed: string[][] = [];
      // A dispatched full run, then the merge queue's.
      for (const run of [['workflow_dispatch', '--input-mode', 'full'], ['merge_group']]) {
        const full = ['.github/ci/select.mjs', '--repo', repo, '--event', ...run];
        const bare = matrixOf(full);
        expect(bare.length, 'the no-durations plan has several shards').toBeGreaterThan(1);
        const selected = (bare[0]?.files ?? '').split(' ').sort();
        expect(selected, 'a full run selects every live test file (the plan reads committed files, so an uncommitted new test file is red here too)')
          .toEqual(live.map((f) => f.replace('server/', '')).sort());
        const none = assigned(bare);
        expect(none.held, 'with no durations, the quarantined file goes to one shard').toEqual(['test/session-hook-atcmd-linear.test.ts']);
        expect(none.all).toEqual(selected);

        const packedRows = matrixOf([...full, '--times', path.join(dir, 'times.json')]);
        const packed = assigned(packedRows);
        expect(packed.all).toEqual(selected);
        expect(packedRows, 'a timing file is charged solo').toHaveLength(3);
        timed.push(none.timing, packed.timing);
      }

      const fastPlan = ['.github/ci/fast-plan.mjs', '--repo', repo, '--base', 'HEAD', '--related', path.join(dir, 'related.json'),
        '--untraced', path.join(dir, 'untraced.json')];
      const both = expect.arrayContaining(['test/session-hook-gate-equivalence.test.ts', 'test/session-hook-atcmd-linear.test.ts']) as string[];
      const fastBare = matrixOf(fastPlan);
      expect(fastBare.length, 'the fast plan with no durations has several shards').toBeGreaterThan(1);
      const chosen = (fastBare[0]?.files ?? '').split(' ').sort();
      expect(chosen, 'the fast plan with no durations holds both files the change relates to').toEqual(both);
      expect(new Set(chosen).size).toBe(chosen.length);
      const fastNone = assigned(fastBare);
      expect(fastNone.all).toEqual(chosen);

      const fastRows = matrixOf([...fastPlan, '--times', path.join(dir, 'times.json')]);
      const planned = fastRows.flatMap((r) => r.files.split(' ')).sort();
      expect(planned, 'the fast plan holds both files the change relates to').toEqual(both);
      expect(new Set(planned).size).toBe(planned.length);
      const fast = assigned(fastRows);
      expect(fast.all).toEqual(planned);

      const list = JSON.parse(readFileSync(path.join(repo, 'server/test/timing-files.json'), 'utf8')) as { file: string }[];
      const due = list.map((e) => e.file).filter((f) => f !== held).map((f) => f.replace('server/', '')).sort();
      expect(timed).toEqual([due, due, due, due]);
      expect(fastNone.timing).toEqual(due.filter((f) => chosen.includes(f)));
      expect(fast.timing).toEqual(due.filter((f) => planned.includes(f)));
      expect(fast.timing).toContain('test/session-hook-gate-equivalence.test.ts');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 180_000);

  // @promise OVD-S149
  it.fails('a failed timing file reds its shard and the required result, and no retry of it is planned', () => {
    const repo = path.resolve(__dirname, '../..');
    const server = path.join(repo, 'server');
    const dir = mkdtempSync(path.join(tmpdir(), 'ccrc-timing-fail-'));
    try {
      const file = 'test/session-hook-gate-equivalence.test.ts';
      const results = path.join(dir, 'results.json');
      const prefix = 'the quiz row costs nothing on a quote-dense command that holds no literal > deny mode at';
      const tail = 'KB: the gated program within 1.15x of the program with the row deleted';
      writeFileSync(results, JSON.stringify({ testResults: [{ name: path.join(server, file), startTime: 0, endTime: 1, wallMs: 1, state: 'fail',
        cases: [{ name: `${prefix} 32 ${tail}`, state: 'pass' }, { name: `${prefix} 64 ${tail}`, state: 'fail' }] },
      // Four files that passed: one failure in five is what the plan retries in the queue.
      ...['a', 'b', 'c', 'd'].map((n) => ({ name: path.join(server, `test/${n}.test.ts`), startTime: 0, endTime: 1, wallMs: 1, state: 'pass' }))] }));
      for (const event of ['merge_group', 'pull_request']) {
        const plan = spawnSync('env', ['-u', 'GITHUB_OUTPUT', '-u', 'GITHUB_STEP_SUMMARY', 'node', '../.github/ci/retry.mjs', 'plan', '--package', 'server',
          '--event', event, '--exit', '1', '--results', results], { cwd: server, encoding: 'utf8' });
        expect(/^retry=(.*)$/m.exec(plan.stdout)?.[1], `${event}: no retry of a timing file is planned`).toBe('');
        expect(plan.status, `${event}: and its failure is not lost`).toBe(1);
      }
      const judge = spawnSync('env', ['-u', 'GITHUB_OUTPUT', '-u', 'GITHUB_STEP_SUMMARY', 'node', '../.github/ci/retry.mjs', 'timing', '--package', 'server',
        '--files', file, '--results', results], { cwd: server, encoding: 'utf8' });
      expect(judge.status, judge.stderr).toBe(1);
      expect(judge.stderr).toContain(file);
      for (const event of ['merge_group', 'pull_request']) {
        const verdict = spawnSync('env', ['SELECT_RESULT=success', 'TYPECHECK_RESULT=success', 'SHARDS_RESULT=failure', 'TESTS=full', 'COUNT=3',
          `EVENT=${event}`, 'FOLLOWUP=', 'node', '.github/ci/verdict.mjs', 'server'], { cwd: repo, encoding: 'utf8' });
        expect(verdict.status, verdict.stdout + verdict.stderr).toBe(1);
      }
      const yml = readFileSync(path.join(repo, '.github/workflows/ci.yml'), 'utf8').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
      const shard = yml.slice(yml.indexOf('\n  server-shard:\n'), yml.indexOf('\n  server-typecheck:\n'));
      const steps = shard.split(/\n {6}- /).slice(1);
      const judging = steps.filter((s) => s.includes('retry.mjs timing '));
      expect(judging, 'one step judges the timing files').toHaveLength(1);
      expect(judging[0]).not.toContain('continue-on-error');
      const judgeStep = judging.join('\n');
      const splitting = steps.filter((s) => s.includes('retry.mjs quarantine ')).join('\n');
      const due = `steps.${/^ *id: (\S+)$/m.exec(splitting)?.[1] ?? ''}.outputs.timing`;
      const when = (/^ *if: (.*)$/m.exec(judgeStep)?.[1] ?? '').replace(/^\$\{\{|\}\}$/g, '').split('&&').map((t) => t.trim());
      expect(when.sort(), 'it runs after a Timing step that failed or never ran').toEqual(['!cancelled()', `${due} != ''`]);
      const given = [...judgeStep.matchAll(/^ *(\w+): \$\{\{ *(\S+) *\}\}$/gm)].filter((m) => m[2] === due).map((m) => `"$${m[1]}"`);
      expect(given, `the judge reads ${due}`).toHaveLength(1);
      expect(/--files (\S+)/.exec(judgeStep)?.[1], "it judges the split's timing files").toBe(given[0]);
      const report = /--results (\S+)/.exec(judgeStep)?.[1] ?? '';
      const writers = steps.filter((s) => s.includes(`CCRC_FILE_TIMES_OUT=${report} `) && s.includes('file-times-reporter.mjs'));
      expect(writers.map((s) => /^name: (.*)$/m.exec(s)?.[1]), "it reads the Timing step's own report, which no other step writes").toEqual(['Timing']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S150
  it.fails('timing work that did not run is red, and only a reported skip whose recorded condition holds is allowed', () => {
    const repo = path.resolve(__dirname, '../..');
    const server = path.join(repo, 'server');
    const dir = mkdtempSync(path.join(tmpdir(), 'ccrc-timing-skip-'));
    try {
      // CCRC_PERF is the condition the real list records: set to '1' the recorded skip does not hold.
      const judge = (file: string, state: string | null, cases: { name: string; state: string }[], perf = ''): number | null => {
        const results = path.join(dir, 'results.json');
        writeFileSync(results, JSON.stringify({ testResults: state === null ? []
          : [{ name: path.join(server, file), startTime: 0, endTime: 1, wallMs: 1, state, cases }] }));
        const r = spawnSync('env', ['-u', 'GITHUB_OUTPUT', '-u', 'GITHUB_STEP_SUMMARY', '-u', 'CCRC_PERF', ...(perf ? [`CCRC_PERF=${perf}`] : []),
          'node', '../.github/ci/retry.mjs', 'timing', '--package', 'server', '--files', file, '--results', results], { cwd: server, encoding: 'utf8' });
        // retry.mjs exits 1 on a crash too, so a refusal counts only when it names the file.
        return r.status === 1 && !r.stderr.includes(file) ? null : r.status;
      };
      const gate = 'test/session-hook-gate-equivalence.test.ts';
      const block = 'the quiz row costs nothing on a quote-dense command that holds no literal >';
      const at = (kb: number): string => `${block} deny mode at ${kb} KB: the gated program within 1.15x of the program with the row deleted`;
      const other = { name: `${block} some other case`, state: 'pass' };
      // The word the shard's own reporter writes for a skipped file, which its cases use too.
      const unrun = fileState({ state: () => 'skipped' });

      // Selected work that did not run.
      expect(judge(gate, unrun, [{ name: at(32), state: unrun }, { name: at(64), state: unrun }]), 'every case skipped').toBe(1);
      expect(judge(gate, null, []), 'no result').toBe(1);
      expect(judge(gate, 'pass', [{ name: at(32), state: 'pass' }, { name: at(64), state: unrun }, other]), 'a named case skipped').toBe(1);
      expect(judge(gate, 'pass', [{ name: at(32), state: 'pass' }, other]), 'a named case matches nothing').toBe(1);
      const absent = spawnSync('env', ['-u', 'GITHUB_OUTPUT', '-u', 'GITHUB_STEP_SUMMARY', 'node', '../.github/ci/retry.mjs', 'timing', '--package', 'server',
        '--files', gate, '--results', path.join(dir, 'never-written.json')], { cwd: server, encoding: 'utf8' });
      expect(absent.status, 'the Timing step never ran').toBe(1);
      expect(absent.stderr).toContain(gate);
      // Controls: every named case passed; an unnamed case may be skipped; a run with no timing file is not red for it.
      expect(judge(gate, 'pass', [{ name: at(32), state: 'pass' }, { name: at(64), state: 'pass' }, { ...other, state: unrun }])).toBe(0);
      expect(judge('', null, []), 'nothing due').toBe(0);

      // The allowed skips are the real list's, and each carries its condition.
      const list = JSON.parse(readFileSync(path.join(repo, 'server/test/timing-files.json'), 'utf8')) as
        { file: string; cases: { pattern: string; allowedSkip?: { when: { env: string; isNot: string }; reason: string } }[] }[];
      const allowed = list.flatMap((e) => e.cases.filter((c) => c.allowedSkip).map((c) => ({ file: e.file, ...c })));
      expect(allowed.length, 'a recorded skip to exercise').toBeGreaterThan(0);
      for (const c of allowed) expect(c.allowedSkip, c.pattern).toEqual({ when: { env: 'CCRC_PERF', isNot: '1' }, reason: expect.stringMatching(/\w/) as string });
      const hook = 'test/session-hook.test.ts';
      const perfCases = [
        'the fleet gate and failure polarity > SessionStart costs no more than 4.2x the cheap PostToolUse arm, on a 200-row registry (40 pairs after a warm-up pair; perf job only, D-6929)',
        'the compaction card — SessionStart(compact) (spec §3.3) > costs no more than 4x the cheap PostToolUse arm with a card present, on a 200-row registry — its OWN ratio (perf job only, D-6929)',
        "the delegation spool leaves the hook's other writers alone > the spool's increment: 40 realistic Bash PostToolUse runs with the spool present cost under 1.5x the same runs without it (median/median), each writing its line",
      ];
      const skipped = perfCases.map((name) => ({ name, state: unrun }));
      expect(judge(hook, 'pass', [...skipped, other]), 'reported as skipped while the condition holds: allowed').toBe(0);
      expect(judge(hook, 'pass', [...skipped.slice(1), other]), 'an allowed skip whose pattern matches no reported case stays red').toBe(1);
      expect(judge(hook, 'pass', [...skipped, other], '1'), 'a reported skip whose condition does not hold is red').toBe(1);
      expect(judge(hook, 'pass', [...skipped.slice(1), { name: perfCases[0] ?? '', state: 'fail' }, other]), 'an allowed skip never excuses a failure').toBe(1);
      // The judge reads the condition from its own environment, so the shard gives it the one the Timing step ran with.
      const yml = readFileSync(path.join(repo, '.github/workflows/ci.yml'), 'utf8').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
      const steps = yml.slice(yml.indexOf('\n  server-shard:\n'), yml.indexOf('\n  server-typecheck:\n')).split(/\n {6}- /).slice(1);
      const condition = (mark: string): string[] => {
        const own = steps.filter((s) => s.includes(mark));
        expect(own, mark).toHaveLength(1);
        return own.join('\n').match(/CCRC_PERF *[:=].*$/gm) ?? [];
      };
      expect(condition('retry.mjs timing '), 'the judge and the Timing step see one CCRC_PERF').toEqual(condition('name: Timing\n'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);

  // @promise OVD-S148
  it.fails('the quarantined timing file runs once in the Quarantine step through its expiry day, then once in the Timing step', () => {
    const repo = path.resolve(__dirname, '../..');
    const dir = mkdtempSync(path.join(tmpdir(), 'ccrc-timing-quarantine-'));
    try {
      const file = 'test/session-hook-atcmd-linear.test.ts';
      writeFileSync(path.join(dir, 'held.json'), JSON.stringify([{ file: `server/${file}`, issue: '#4947', added: '2026-12-14', expires: '2026-12-28', reason: 'x' }]));
      const split = (today: string, shard: string): { quarantined: string; timing: string; ordinary: string } => {
        const out = path.join(dir, 'run.txt');
        const r = spawnSync('env', ['-u', 'GITHUB_OUTPUT', '-u', 'GITHUB_STEP_SUMMARY', 'node', '../.github/ci/retry.mjs', 'quarantine', '--package', 'server', '--files', `test/ci-shards.test.ts ${file}`,
          '--run-out', out, '--today', today, '--quarantine', path.join(dir, 'held.json'), ...(shard ? ['--shard', shard] : [])],
        { cwd: path.join(repo, 'server'), encoding: 'utf8' });
        expect(r.status, r.stderr).toBe(0);
        return { quarantined: /^files=(.*)$/m.exec(r.stdout)?.[1] ?? '', timing: /^timing=(.*)$/m.exec(r.stdout)?.[1] ?? '', ordinary: readFileSync(out, 'utf8').trim() };
      };
      expect(split('2026-12-29', ''), 'the day after its expiry').toEqual({ quarantined: '', timing: file, ordinary: 'test/ci-shards.test.ts' });
      expect(split('2026-12-28', ''), 'its expiry day').toEqual({ quarantined: file, timing: '', ordinary: 'test/ci-shards.test.ts' });
      // With no durations a file is assigned by its place among the timing and quarantined files. This is the only one, so shard 1 has it.
      expect(split('2026-12-28', '1/2')).toEqual({ quarantined: file, timing: '', ordinary: 'test/ci-shards.test.ts' });
      expect(split('2026-12-28', '2/2')).toEqual({ quarantined: '', timing: '', ordinary: 'test/ci-shards.test.ts' });
      expect(split('2026-12-29', '1/2')).toEqual({ quarantined: '', timing: file, ordinary: 'test/ci-shards.test.ts' });
      expect(split('2026-12-29', '2/2')).toEqual({ quarantined: '', timing: '', ordinary: 'test/ci-shards.test.ts' });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S151
  it.fails('every server test that holds a measured cost to a ratio is on the list, with its files and its timing cases', () => {
    const repo = path.resolve(__dirname, '../..');
    const listPath = path.join(repo, 'server/test/timing-files.json');
    expect(existsSync(listPath), 'server/test/timing-files.json').toBe(true);
    const list = JSON.parse(readFileSync(listPath, 'utf8')) as { file: string; cases: { pattern: string }[] }[];
    // Processor time: node's own counter, bash's `times`, or the shared runner. Wall time: a clock, and a quotient of two
    // readings held under a bound, or a title that promises "Nx".
    const readsCost = (text: string): boolean => /\bcpuUsage\(\)|\btimes >&2|\/cpuRun\.js'/.test(text)
      || (/\b(?:performance|Date)\.now\(\)/.test(text)
        && (/expect\(\s*[\w.]+ \/ [A-Za-z_][^\n]*toBeLessThan(?:OrEqual)?\([\d.]+\)/.test(text)
          || /^\s*it[^\n]*\(['"`][^\n]*(?:no more than|cost under) [\d.]+x /m.test(text)));
    const faults = (entries: { file: string; cases: { pattern: string }[] }[], sources: Map<string, string>): string[] => [
      ...[...sources].filter(([f, text]) => readsCost(text) && !entries.some((e) => e.file === f)).map(([f]) => `not listed: ${f}`),
      ...entries.filter((e) => !sources.has(e.file)).map((e) => `no such file: ${e.file}`),
      ...entries.filter((e) => !(e.cases?.length > 0) || e.cases.some((c) => !c.pattern)).map((e) => `names no case: ${e.file}`),
    ];
    const sources = new Map<string, string>((readdirSync(path.join(repo, 'server/test'), { recursive: true, encoding: 'utf8' }))
      .filter((f) => f.endsWith('.test.ts')).map((f) => [`server/test/${f}`, readFileSync(path.join(repo, 'server/test', f), 'utf8')] as const));
    expect(faults(list, sources)).toEqual([]);
    // The census can fail, in each of its three ways, over the real list.
    const first = list[0]?.file ?? '';
    expect(faults(list.slice(1), sources)).toEqual([`not listed: ${first}`]);
    expect(faults([...list, { file: 'server/test/gone.test.ts', cases: [{ pattern: 'x' }] }], sources)).toEqual(['no such file: server/test/gone.test.ts']);
    expect(faults([{ file: first, cases: [] }, ...list.slice(1)], sources)).toEqual([`names no case: ${first}`]);
  }, 60_000);
});
