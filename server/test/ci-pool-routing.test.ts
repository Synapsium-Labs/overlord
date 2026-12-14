// The spot runners' routing (fast-merge spec §15.8, plan P3.1 and P3.2; D-9683, D-9685).
//
// Every job that can run in the merge queue chooses its runner with ONE expression: the ephemeral spot pool
// (`ccrc-spot`) only when the repository variable `CI_POOL_EVENTS` names the run's event, never for a pull request,
// and never for a queue group whose plan runs the whole suite (`select`'s `weight`). With the variable unset every
// job is hosted, so this merges before anything is applied, and setting it to `[]` is the way back.
//
// Measured, not trusted to a comment: every `runs-on:` under `.github/workflows/` is read; the two expressions are
// EVALUATED (a small evaluator of the grammar they use: string literals, `!=`/`==`, `&&`, `||`, `contains`,
// `fromJSON` and three context paths, with GitHub's value-returning `&&`/`||`), so a reordered or weakened expression
// reds here, not on the fleet. And no routed step may need sudo: the job user on the image has none (D-9685).
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { routeWeight } from '../../.github/ci/select.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKFLOWS = join(REPO, '.github', 'workflows');
const CI = '.github/workflows/ci.yml';

/** The routing, written once per form. `FULL` reads the plan's weight; `LIGHT` is for a job with no `select` need. */
const POOL = "github.event_name != 'pull_request' && contains(fromJSON(vars.CI_POOL_EVENTS || '[]'), github.event_name)";
export const FULL = `\${{ ${POOL} && needs.select.outputs.weight != 'full' && 'ccrc-spot' || 'ubuntu-24.04' }}`;
export const LIGHT = `\${{ ${POOL} && 'ccrc-spot' || 'ubuntu-24.04' }}`;

/** The queue's jobs (plan P3.1), by form. A job joins a list only by a reviewed edit here. */
const ROUTED_FULL = ['fast-plan', 'server-shard', 'server-typecheck', 'server', 'pwa-shard', 'pwa-static', 'node-floor'];
const ROUTED_LIGHT = ['select', 'deps', 'test', 'pwa', 'build-pwa', 'browser-pwa'];

const read = (rel: string): string => readFileSync(join(REPO, rel), 'utf8');

/** The `jobs:` map of a workflow, job name to its block's lines (top-level keys at two spaces). */
export function jobsOf(text: string): Map<string, string[]> {
  const lines = text.split('\n');
  const start = lines.indexOf('jobs:');
  const out = new Map<string, string[]>();
  let cur: string | null = null;
  for (const line of lines.slice(start + 1)) {
    const m = /^ {2}([A-Za-z0-9_-]+):\s*(#.*)?$/.exec(line);
    if (m) { cur = m[1]!; out.set(cur, []); continue; }
    if (/^\S/.test(line)) break;
    if (cur !== null) out.get(cur)!.push(line);
  }
  return out;
}

/** A job's own `runs-on:` value (four spaces in), or null. */
export const runsOn = (block: string[]): string | null =>
  block.map((l) => /^ {4}runs-on:\s*(.+?)\s*$/.exec(l)?.[1]).find((v) => v !== undefined) ?? null;

/** A job's `needs:` names, from the flow list or the single name. */
const needsOf = (block: string[]): string[] => {
  const v = block.map((l) => /^ {4}needs:\s*(.+?)\s*$/.exec(l)?.[1]).find((x) => x !== undefined);
  if (v === undefined) return [];
  return v.replace(/^\[|\]$/g, '').split(',').map((s) => s.trim()).filter(Boolean);
};

/** What a `runs-on:` value is: hosted, a macOS label, the matrix's, one of the two routing forms, or unplaced. */
export function runnerClass(value: string): 'hosted' | 'macos' | 'matrix' | 'full' | 'light' | 'unplaced' {
  if (value === 'ubuntu-24.04') return 'hosted';
  if (/^macos-[a-z0-9.-]+$/.test(value)) return 'macos';
  if (value === '${{ matrix.runner }}') return 'matrix';
  if (value === FULL) return 'full';
  if (value === LIGHT) return 'light';
  return 'unplaced';
}

// ── the evaluator ─────────────────────────────────────────────────────────────────────────────────────────────────────

type Val = string | boolean | null | Val[];
interface Ctx { event: string; poolEvents?: string; weight?: string }

/** Evaluates one `${{ … }}` of the grammar above against a context, as GitHub does: `&&` gives its left operand when
 *  that is falsy and its right otherwise, `||` its left when truthy, `!=`/`==` compare strings, `fromJSON` parses,
 *  `contains(array, item)` tests membership. An unset variable reads as `''`. Anything outside the grammar throws. */
export function evaluate(expr: string, ctx: Ctx): Val {
  const body = /^\$\{\{\s*([\s\S]*?)\s*\}\}$/.exec(expr)?.[1];
  if (body === undefined) throw new Error(`not an expression: ${expr}`);
  const toks = body.match(/'[^']*'|&&|\|\||!=|==|[(),]|[A-Za-z_][\w.-]*/g) ?? [];
  let i = 0;
  const peek = (): string | undefined => toks[i];
  const take = (t?: string): string => {
    const x = toks[i++];
    if (x === undefined || (t !== undefined && x !== t)) throw new Error(`expected ${t ?? 'a token'} at ${i}, got ${x}`);
    return x;
  };
  const truthy = (v: Val): boolean => v !== null && v !== false && v !== '';
  const path = (p: string): Val => {
    if (p === 'github.event_name') return ctx.event;
    if (p === 'vars.CI_POOL_EVENTS') return ctx.poolEvents ?? '';
    if (p === 'needs.select.outputs.weight') return ctx.weight ?? '';
    throw new Error(`unknown context path: ${p}`);
  };
  const primary = (): Val => {
    const t = take();
    if (t.startsWith("'")) return t.slice(1, -1);
    if (t === '(') { const v = or(); take(')'); return v; }
    if (t === 'fromJSON' || t === 'contains') {
      take('(');
      const a = or();
      if (t === 'fromJSON') { take(')'); return JSON.parse(String(a)) as Val; }
      take(',');
      const b = or();
      take(')');
      if (!Array.isArray(a)) throw new Error('contains needs an array here');
      return a.includes(b as string);
    }
    return path(t);
  };
  const cmp = (): Val => {
    const a = primary();
    if (peek() === '!=' || peek() === '==') { const op = take(); const b = primary(); return op === '!=' ? a !== b : a === b; }
    return a;
  };
  const and = (): Val => { let a = cmp(); while (peek() === '&&') { take(); const b = cmp(); a = truthy(a) ? b : a; } return a; };
  const or = (): Val => { let a = and(); while (peek() === '||') { take(); const b = and(); a = truthy(a) ? a : b; } return a; };
  const v = or();
  if (i !== toks.length) throw new Error(`trailing tokens from ${i}: ${toks.slice(i).join(' ')}`);
  return v;
}

const EVENTS = ['pull_request', 'merge_group', 'push', 'schedule', 'workflow_dispatch', 'workflow_call', 'workflow_run'];

describe('the routing expression (spec §15.8)', () => {
  it('with CI_POOL_EVENTS unset, every event and weight is hosted', () => {
    for (const expr of [FULL, LIGHT]) {
      for (const event of EVENTS) {
        for (const weight of ['', 'light', 'full']) expect(evaluate(expr, { event, weight }), `${event}/${weight}`).toBe('ubuntu-24.04');
      }
    }
  });

  it('`[]` is the way back: hosted for every event', () => {
    for (const event of EVENTS) expect(evaluate(FULL, { event, poolEvents: '[]', weight: 'light' })).toBe('ubuntu-24.04');
  });

  it('a named event runs on spot; a pull request never does, even when named', () => {
    const pool = '["merge_group","workflow_run","pull_request"]';
    expect(evaluate(FULL, { event: 'merge_group', poolEvents: pool, weight: 'light' })).toBe('ccrc-spot');
    expect(evaluate(LIGHT, { event: 'workflow_run', poolEvents: pool })).toBe('ccrc-spot');
    expect(evaluate(FULL, { event: 'pull_request', poolEvents: pool, weight: 'light' })).toBe('ubuntu-24.04');
    expect(evaluate(LIGHT, { event: 'pull_request', poolEvents: pool })).toBe('ubuntu-24.04');
    expect(evaluate(FULL, { event: 'push', poolEvents: pool, weight: 'light' })).toBe('ubuntu-24.04');
  });

  it('a queue group whose plan runs the whole suite stays hosted; a skipped plan (no weight) does not hold a job back', () => {
    const pool = '["merge_group"]';
    expect(evaluate(FULL, { event: 'merge_group', poolEvents: pool, weight: 'full' })).toBe('ubuntu-24.04');
    expect(evaluate(FULL, { event: 'merge_group', poolEvents: pool, weight: '' })).toBe('ccrc-spot');
  });

  it('the evaluator itself refuses what it does not know (so a new term cannot pass unread)', () => {
    expect(() => evaluate("${{ github.ref == 'x' && 'ccrc-spot' || 'ubuntu-24.04' }}", { event: 'push' })).toThrow(/unknown context/);
    expect(() => evaluate('ccrc-spot', { event: 'push' })).toThrow(/not an expression/);
  });
});

describe('every runs-on under .github/workflows/ is placed (P3.1)', () => {
  const files = readdirSync(WORKFLOWS).filter((f) => /\.ya?ml$/.test(f)).sort();

  it('each job runs hosted, on macOS, from its matrix, or by one of the two routing forms', () => {
    const bad: string[] = [];
    for (const f of files) {
      for (const [name, block] of jobsOf(read(`.github/workflows/${f}`))) {
        const v = runsOn(block);
        if (v !== null && runnerClass(v) === 'unplaced') bad.push(`${f}:${name}: ${v}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('a bare `ccrc-spot` label is unplaced (the classifier is not vacuous)', () => {
    expect(runnerClass('ccrc-spot')).toBe('unplaced');
    expect(runnerClass("${{ 'ccrc-spot' }}")).toBe('unplaced');
    expect(runnerClass(FULL.replace("github.event_name != 'pull_request' && ", ''))).toBe('unplaced');
    const [, job] = [...jobsOf('jobs:\n  x:\n    runs-on: ccrc-spot\n    steps: []\n')][0]!;
    expect(runnerClass(runsOn(job)!)).toBe('unplaced');
  });

  it('exactly the queue\'s jobs are routed, each by its form, and a FULL job needs `select`', () => {
    const jobs = jobsOf(read(CI));
    const routed = [...jobs].filter(([, b]) => ['full', 'light'].includes(runnerClass(runsOn(b) ?? '')));
    expect(routed.map(([n]) => n).sort()).toEqual([...ROUTED_FULL, ...ROUTED_LIGHT].sort());
    for (const n of ROUTED_FULL) {
      expect(runsOn(jobs.get(n)!), n).toBe(FULL);
      expect(needsOf(jobs.get(n)!), n).toContain('select');
    }
    for (const n of ROUTED_LIGHT) expect(runsOn(jobs.get(n)!), n).toBe(LIGHT);
  });

  it('no other workflow routes: the release workflows and the rest stay hosted', () => {
    for (const f of files.filter((x) => x !== 'ci.yml')) {
      for (const [name, block] of jobsOf(read(`.github/workflows/${f}`))) {
        expect(['full', 'light'], `${f}:${name}`).not.toContain(runnerClass(runsOn(block) ?? 'ubuntu-24.04'));
      }
    }
  });

  it('jobs that run on pull_request alone, and the trusted-run evidence, stay hosted', () => {
    const jobs = jobsOf(read(CI));
    for (const n of ['ledger-guard', 'storybook-a11y', 'full-suite', 'trace-shard', 'map-build', 'times-build', 'server-perf', 'mask-perf']) {
      expect(runsOn(jobs.get(n)!), n).toBe('ubuntu-24.04');
    }
  });

  it('select publishes the weight the FULL form reads: full only for a queue group that runs the whole suite', () => {
    const select = jobsOf(read(CI)).get('select')!.join('\n');
    expect(select).toContain('weight: ${{ steps.select.outputs.weight }}');
    expect(routeWeight('merge_group', 'full')).toBe('full');
    expect(routeWeight('merge_group', 'selected')).toBe('light');
    for (const event of EVENTS.filter((e) => e !== 'merge_group')) expect(routeWeight(event, 'full'), event).toBe('light');
  });
});

// ── P3.2: no sudo on the image (D-9685) ───────────────────────────────────────────────────────────────────────────────

/** Each `run:` block of a job or composite action, as text (the `run: |` body, or the one-line value). */
export function runBlocks(lines: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^(\s*)(?:- )?run:\s*(.*)$/.exec(lines[i]!);
    if (!m) continue;
    if (m[2] !== '|' && m[2] !== '>') { out.push(m[2]!); continue; }
    const indent = m[1]!.length;
    const body: string[] = [];
    for (i++; i < lines.length && (lines[i]!.trim() === '' || lines[i]!.search(/\S/) > indent); i++) body.push(lines[i]!);
    i--;
    out.push(body.join('\n'));
  }
  return out;
}

const PRIVILEGED = /\bsudo\b|apt-bounded\.sh|\bapt-get\b/;

/** A run block's privileged use is guarded when the block first checks for what it would install (`command -v`)
 *  and leaves with `exit 0` when nothing is missing, both before the first privileged line. */
export function unguardedPrivilege(block: string): boolean {
  const lines = block.split('\n').filter((l) => !/^\s*#/.test(l));
  const first = lines.findIndex((l) => PRIVILEGED.test(l));
  if (first < 0) return false;
  const before = lines.slice(0, first).join('\n');
  return !(/command -v/.test(before) && /\bexit 0\b/.test(before));
}

describe('a routed job needs no sudo (P3.2, D-9685)', () => {
  const jobs = jobsOf(read(CI));
  const routed = [...ROUTED_FULL, ...ROUTED_LIGHT];

  it('no routed job\'s own step calls sudo, apt-get or apt-bounded.sh', () => {
    const bad = routed.flatMap((n) => runBlocks(jobs.get(n)!).filter((b) => PRIVILEGED.test(b.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n'))).map(() => n));
    expect(bad).toEqual([]);
  });

  it('a composite action a routed job uses reaches sudo only behind a present-first check', () => {
    const actions = new Set(routed.flatMap((n) => jobs.get(n)!.map((l) => /uses:\s*\.\/(\.github\/actions\/[\w-]+)/.exec(l)?.[1]).filter((x): x is string => x !== undefined)));
    expect([...actions]).toContain('.github/actions/server-deps');
    const bad: string[] = [];
    for (const a of actions) {
      runBlocks(read(`${a}/action.yml`).split('\n')).forEach((b, k) => { if (unguardedPrivilege(b)) bad.push(`${a} run ${k}`); });
    }
    expect(bad).toEqual([]);
  });

  it('the guard is not vacuous: a bare sudo, or one before its check, is unguarded', () => {
    expect(unguardedPrivilege('sudo apt-get install -y jq')).toBe(true);
    expect(unguardedPrivilege('.github/ci/apt-bounded.sh 180 true\ncommand -v jq || exit 0')).toBe(true);
    expect(unguardedPrivilege('command -v jq > /dev/null && exit 0\nsudo dpkg -i x.deb')).toBe(false);
    expect(runBlocks(['    - run: |', '        sudo true', '    - run: echo hi'])).toEqual(['        sudo true', 'echo hi']);
  });

  it('the image carries every binary server-deps checks for, so its apt arm never runs there', () => {
    const deps = read('.github/actions/server-deps/action.yml');
    const bins = /for bin in ([\w ]+); do command -v/.exec(deps)?.[1]?.split(/\s+/) ?? [];
    expect(bins.length).toBeGreaterThan(0);
    const provision = read('deploy/ci-runners/ami/provision.sh');
    const pkgs = /apt-get -y install --no-install-recommends \\\n([^\n]+)/.exec(provision)?.[1]?.trim().split(/\s+/) ?? [];
    expect(bins.filter((b) => !pkgs.includes(b))).toEqual([]);
  });

  it('storybook-a11y, whose `playwright install-deps` needs sudo, is not routed', () => {
    expect(routed).not.toContain('storybook-a11y');
    expect(jobs.get('storybook-a11y')!.join('\n')).toMatch(/install-deps/);
  });
});
