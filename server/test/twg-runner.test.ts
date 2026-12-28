// Kit wave 23, Task 4 (plan docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md, Point 2, Decision 6, Review Focus 2): the twg
// runner. Every case runs a FIXTURE binary, a small Node script under the test's own temp slot, through the real bounded
// spawner and the system env program. No real `twg` runs, nothing reaches a network or a real home.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { constants as osConstants } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TWG_ENV_NAMES, TWG_FORBIDDEN_ENV, TWG_OPS, TWG_OP_NAMES, type TwgOp } from '../../shared/twgManifest.js';
import type { StdinSpawnHost } from '../../shared/spawn.mjs';
import { ensureTwgSlot, twgBinaryPathOf, twgSlotOf } from '../src/kit/twgBinary.js';
import { PASSTHROUGH_ANSWER_BUDGET_MS } from '../src/kit/oauthSession.js';
import {
  TWG_DRAIN_MS, TWG_KILL_GRACE_MS, TWG_MAX_STDERR_BYTES, TWG_MAX_STDOUT_BYTES, makeTwgRunner, type TwgRunResult, type TwgRunner,
} from '../src/kit/twgRunner.js';
import { twgArgvOf, twgEnvOf } from '../src/kit/twgPolicy.js';
import { mkTmp } from './tmpHelpers.js';

const REAL_HOST: StdinSpawnHost = { spawn, signals: osConstants.signals };
const VERSION = '9.9.9';
const sha = (b: string): string => createHash('sha256').update(b).digest('hex');

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

interface Rig { slot: string; bin: string; record: string; childRecord: string; pin: { version: string; sha256: string } }

/** The fixture binary's text: a Node script that records its argv, environment and working directory to `record`, then runs `body`. */
function scriptOf(record: string, childRecord: string, body: string): string {
  return [
    `#!${process.execPath}`,
    `const fs = require('node:fs');`,
    `const cp = require('node:child_process');`,
    `const RECORD = ${JSON.stringify(record)};`,
    `const CHILD_RECORD = ${JSON.stringify(childRecord)};`,
    `fs.writeFileSync(RECORD, JSON.stringify({ argv: process.argv, env: process.env, cwd: process.cwd(), pid: process.pid }));`,
    body,
    '',
  ].join('\n');
}

/** A slot under the test's own temp directory holding the fixture binary, and the pin that names its bytes. */
async function rig(body: string): Promise<Rig> {
  const root = mkTmp('twg-run-');
  const slot = twgSlotOf(root);
  expect(await ensureTwgSlot(slot)).toEqual({ ok: true });
  const bin = twgBinaryPathOf(slot, VERSION);
  const record = path.join(root, 'record.json');
  const childRecord = path.join(root, 'child.json');
  const text = scriptOf(record, childRecord, body);
  mkdirSync(path.dirname(bin), { recursive: true, mode: 0o700 });
  writeFileSync(bin, text, { mode: 0o700 });
  chmodSync(bin, 0o700);
  return { slot, bin, record, childRecord, pin: { version: VERSION, sha256: sha(text) } };
}

const recordOf = (file: string): { argv: string[]; env: Record<string, string>; cwd: string; pid: number } =>
  JSON.parse(readFileSync(file, 'utf8')) as { argv: string[]; env: Record<string, string>; cwd: string; pid: number };

const makeRunner = (r: Rig, extra: { boundMs?: number; maxConcurrent?: number; host?: StdinSpawnHost } = {}): TwgRunner =>
  makeTwgRunner({ slot: r.slot, pin: r.pin, host: extra.host ?? REAL_HOST, ...(extra.boundMs === undefined ? {} : { boundMs: extra.boundMs }),
    ...(extra.maxConcurrent === undefined ? {} : { maxConcurrent: extra.maxConcurrent }) });

const ranOf = (r: TwgRunResult): Extract<TwgRunResult, { kind: 'ran' }> => {
  expect(r.kind, JSON.stringify(r).slice(0, 300)).toBe('ran');
  return r as Extract<TwgRunResult, { kind: 'ran' }>;
};

describe('forget (PR B, slice 1)', () => {
  it('keeps a placed answer until it is told to forget, and never keeps a check begun before that', async () => {
    const r = await rig('process.stdout.write("{}");');
    let checks = 0;
    let release: () => void = () => {};
    let hold: Promise<void> | null = null;
    const runner = makeTwgRunner({ slot: r.slot, pin: r.pin, host: REAL_HOST, readBinary: async () => { checks++; await hold; return { kind: 'placed', path: r.bin }; } });
    await runner.run(someOp());
    await runner.run(someOp());
    expect(checks).toBe(1);
    runner.forget();
    hold = new Promise((done) => { release = done; });
    const under = runner.run(someOp());
    await vi.waitFor(() => { expect(checks).toBe(2); });
    runner.forget();
    release();
    ranOf(await under);
    ranOf(await runner.run(someOp()));
    expect(checks, 'the check under way at the second forget was kept').toBe(3);
  });
});

describe('withNone, sign-out\'s hold (PR B, slice 2)', () => {
  it('a run still being prepared when the hold begins starts no process and answers busy', async () => {
    const r = await rig('process.stdout.write("{}");');
    let checked: () => void = () => {};
    const check = new Promise<void>((done) => { checked = done; });
    const runner = makeTwgRunner({ slot: r.slot, pin: r.pin, host: REAL_HOST, readBinary: async () => { await check; return { kind: 'placed', path: r.bin }; } });
    const preparing = runner.run(someOp());
    const holding = runner.withNone(async () => existsSync(r.record));
    checked();
    expect(await preparing).toEqual({ kind: 'busy' });
    expect(await holding).toEqual({ kind: 'done', value: false });
    expect(existsSync(r.record)).toBe(false);
  });

  it('a run that has started no process yet and will not answer keeps the hold busy, though no group stands', async () => {
    const r = await rig('process.stdout.write("{}");');
    let checked: () => void = () => {};
    const check = new Promise<void>((done) => { checked = done; });
    // The hold's wait is the bound and about six seconds, so the bound is as short as it goes.
    const runner = makeTwgRunner({ slot: r.slot, pin: r.pin, host: REAL_HOST, boundMs: 1, readBinary: async () => { await check; return { kind: 'placed', path: r.bin }; } });
    const stuck = runner.run(someOp());
    let acted = false;
    expect(await runner.withNone(async () => { acted = true; })).toEqual({ kind: 'busy' });
    expect(acted).toBe(false);
    expect(existsSync(r.record), 'the premise: no process was started').toBe(false);
    checked();
    await stuck;
  }, 30_000);

  it('a second hold beside a standing one answers busy, and a throw in the act leaves no hold behind', async () => {
    const r = await rig('process.stdout.write("{}");');
    const runner = makeTwgRunner({ slot: r.slot, pin: r.pin, host: REAL_HOST });
    const out = await runner.withNone(async (run) => ({ second: await runner.withNone(async () => 'acted'), admitted: await runner.run(someOp()), own: (await run(someOp())).kind }));
    expect(out).toEqual({ kind: 'done', value: { second: { kind: 'busy' }, admitted: { kind: 'busy' }, own: 'ran' } });
    await expect(runner.withNone(async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    ranOf(await runner.run(someOp()));
  });

  it('a group this server may not ask about counts as standing: only "no such process" says it is gone', async () => {
    const r = await rig('process.stdout.write("{}");');
    const runner = makeTwgRunner({ slot: r.slot, pin: r.pin, host: REAL_HOST });
    const real = process.kill.bind(process);
    const asked = vi.spyOn(process, 'kill').mockImplementation((pid, sig) => {
      if (pid < 0 && sig === 0) throw Object.assign(new Error('not permitted'), { code: 'EPERM' });
      return real(pid, sig);
    });
    ranOf(await runner.run(someOp()));
    expect(await runner.withNone(async () => 'acted')).toEqual({ kind: 'busy' });
    asked.mockRestore();
    expect(await runner.withNone(async () => 'acted')).toEqual({ kind: 'done', value: 'acted' });
  }, 30_000);

  it('a process an answered call left behind is gone before the act begins', async () => {
    const r = await rig([
      `const kid = cp.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], { stdio: 'ignore' });`,
      `kid.unref();`,
      `fs.writeFileSync(CHILD_RECORD, JSON.stringify({ pid: kid.pid }));`,
      `process.stdout.write("{}");`,
    ].join('\n'));
    const runner = makeTwgRunner({ slot: r.slot, pin: r.pin, host: REAL_HOST });
    ranOf(await runner.run(someOp()));
    const kid = (JSON.parse(readFileSync(r.childRecord, 'utf8')) as { pid: number }).pid;
    expect(alive(kid), 'the premise: the child outlived its call').toBe(true);
    expect(await runner.withNone(async () => alive(kid))).toEqual({ kind: 'done', value: false });
  });
});

/** An operation call with every input given a placeholder value (twgArgvOf builds, never validates). */
function someOp(): { kind: 'op'; op: (typeof TWG_OP_NAMES)[number]; inputs: Record<string, string> } {
  const name = TWG_OP_NAMES[0]!;
  const o = TWG_OPS[name] as TwgOp;
  return { kind: 'op', op: name, inputs: Object.fromEntries(o.inputs.map((i) => [i.name, 'v1'])) };
}

const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function goneWithin(pid: number, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (!alive(pid)) return true; await new Promise((r) => setTimeout(r, 50)); }
  return !alive(pid);
}

describe('the named bounds', () => {
  it('are the plan numbers', () => {
    expect(TWG_KILL_GRACE_MS).toBe(2000);
    expect(TWG_MAX_STDOUT_BYTES).toBe(4 * 1024 * 1024);
    expect(TWG_DRAIN_MS).toBe(1000);
    expect(TWG_MAX_STDERR_BYTES).toBe(64 * 1024);
    expect(PASSTHROUGH_ANSWER_BUDGET_MS).toBe(25_000);
  });
});

describe('the environment and argv the binary sees (Review Focus 2)', () => {
  it('sees exactly the seven names, none of the process environment, even with every forbidden name set', async () => {
    const stubbed = [...TWG_FORBIDDEN_ENV, 'TERM', 'XDG_CONFIG_HOME', 'CANARY_TWG_RUNNER_ONLY'];
    for (const n of stubbed) vi.stubEnv(n, 'leak-me');
    const r = await rig('process.stdout.write("{}");');
    const res = ranOf(await makeRunner(r).run({ kind: 'act', act: 'refresh' }));
    expect(res.run.exit).toBe(0);
    const rec = recordOf(r.record);
    expect(Object.keys(rec.env).sort()).toEqual([...TWG_ENV_NAMES].sort());
    for (const n of stubbed) expect(Object.hasOwn(rec.env, n), n).toBe(false);
    expect(rec.env).toEqual({ ...twgEnvOf(r.slot, rec.cwd) });
  });

  it('is handed the argv twgArgvOf builds, for an operation and for an act, in the call directory that is gone afterwards', async () => {
    const r = await rig('process.stdout.write("{}");');
    const runner = makeRunner(r);
    const call = someOp();
    const dirs: string[] = [];
    for (const x of [call, { kind: 'act', act: 'login' } as const, { kind: 'act', act: 'logout' } as const, { kind: 'act', act: 'refresh' } as const]) {
      ranOf(await runner.run(x));
      const rec = recordOf(r.record);
      expect(rec.argv.slice(2)).toEqual(twgArgvOf(x));
      expect(rec.argv[1]).toBe(r.bin);
      expect(path.dirname(rec.cwd)).toBe(path.join(r.slot, 'tmp'));
      expect(rec.env['TMPDIR']).toBe(rec.cwd);
      expect(existsSync(rec.cwd), rec.cwd).toBe(false);
      dirs.push(rec.cwd);
    }
    expect(new Set(dirs).size).toBe(dirs.length);
  });

  it('names the act, and the mask holds the slot, its home, the binary and the call directory', async () => {
    const r = await rig('process.stdout.write("{}");');
    const runner = makeRunner(r);
    expect(ranOf(await runner.run(someOp())).run.act).toBe('op');
    for (const act of ['login', 'logout', 'refresh'] as const) expect(ranOf(await runner.run({ kind: 'act', act })).run.act).toBe(act);
    const res = ranOf(await runner.run(someOp()));
    const rec = recordOf(r.record);
    expect([...res.mask.paths]).toEqual([r.slot, path.join(r.slot, 'home'), r.bin, rec.cwd]);
  });
});

describe('what a finished run answers', () => {
  it('keeps stdout, stderr and exit 0 apart', async () => {
    const r = await rig('process.stderr.write("some prose\\n"); process.stdout.write(JSON.stringify({ a: 1 }));');
    const res = ranOf(await makeRunner(r).run(someOp()));
    expect(res.run).toEqual({ act: 'op', exit: 0, stdout: '{"a":1}', stderr: 'some prose\n', timedOut: false, tooLarge: false });
  });

  it('keeps an exit of 77 as 77', async () => {
    const r = await rig('process.stderr.write("sign in\\n"); process.stdout.write("{}"); process.exit(77);');
    const res = ranOf(await makeRunner(r).run(someOp()));
    expect(res.run.exit).toBe(77);
    expect(res.run.timedOut).toBe(false);
    expect(res.run.tooLarge).toBe(false);
  });

  it('keeps stderr to 64 KiB', async () => {
    const r = await rig('process.stderr.write("e".repeat(200 * 1024)); process.stdout.write("{}");');
    const res = ranOf(await makeRunner(r).run(someOp()));
    expect(res.run.exit).toBe(0);
    expect(res.run.stderr.length).toBe(64 * 1024);
    expect(res.run.stdout).toBe('{}');
  });

  it('answers tooLarge, with both streams empty, past 4 MiB of stdout', async () => {
    const r = await rig('process.stderr.write("noise"); process.stdout.write("a".repeat(5 * 1024 * 1024)); setTimeout(() => {}, 60000);');
    const res = ranOf(await makeRunner(r).run(someOp()));
    expect(res.run).toEqual({ act: 'op', exit: null, stdout: '', stderr: '', timedOut: false, tooLarge: true });
    expect(existsSync(recordOf(r.record).cwd)).toBe(false);
  }, 30_000);
});

describe('the bound', () => {
  it('stops the fixture and its child, answers timedOut, and removes the call directory', async () => {
    const r = await rig([
      `const kid = cp.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' });`,
      `fs.writeFileSync(CHILD_RECORD, JSON.stringify({ pid: kid.pid }));`,
      `setTimeout(() => {}, 60000);`,
    ].join('\n'));
    const res = ranOf(await makeRunner(r, { boundMs: 300 }).run(someOp()));
    expect(res.run).toEqual({ act: 'op', exit: null, stdout: '', stderr: '', timedOut: true, tooLarge: false });
    const rec = recordOf(r.record);
    const kid = JSON.parse(readFileSync(r.childRecord, 'utf8')) as { pid: number };
    expect(await goneWithin(rec.pid, 5000), 'the fixture').toBe(true);
    expect(await goneWithin(kid.pid, 5000), 'its child').toBe(true);
    expect(existsSync(rec.cwd)).toBe(false);
  }, 30_000);
});

describe('the concurrency bound', () => {
  it('answers busy at once past maxConcurrent, and runs again once a run is done', async () => {
    const r = await rig('setTimeout(() => process.stdout.write("{}"), 800);');
    const runner = makeRunner(r, { maxConcurrent: 1 });
    const first = runner.run(someOp());
    const second = await runner.run(someOp());
    expect(second).toEqual({ kind: 'busy' });
    expect(ranOf(await first).run.exit).toBe(0);
    expect(ranOf(await runner.run(someOp())).run.exit).toBe(0);
  }, 30_000);

  it('releases the count when a run ends in a refusal of the binary', async () => {
    const r = await rig('process.stdout.write("{}");');
    const runner = makeRunner(r, { maxConcurrent: 1 });
    writeFileSync(r.bin, 'changed', { mode: 0o700 });
    expect((await runner.run(someOp())).kind).toBe('binary');
    expect((await runner.run(someOp())).kind).toBe('binary');
  });
});

describe('the binary check', () => {
  it('answers binary unplaced when nothing is placed (never remembered), and runs once it is placed', async () => {
    const r = await rig('process.stdout.write("{}");');
    // An absent binary is unplaced: rename the placed one away.
    renameSync(r.bin, `${r.bin}.aside`);
    const runner = makeRunner(r);
    expect(await runner.run(someOp())).toEqual({ kind: 'binary', state: { kind: 'unplaced' } });
    expect(existsSync(r.record)).toBe(false);
    renameSync(`${r.bin}.aside`, r.bin);
    expect(ranOf(await runner.run(someOp())).run.exit).toBe(0);
  });

  it('remembers a placed answer for the runner\'s life, and a new runner measures again', async () => {
    const r = await rig('process.stdout.write("{}");');
    const runner = makeRunner(r);
    expect(ranOf(await runner.run(someOp())).run.exit).toBe(0);
    writeFileSync(r.bin, `${readFileSync(r.bin, 'utf8')}// changed\n`);
    expect(ranOf(await runner.run(someOp())).run.exit).toBe(0);
    expect(await makeRunner(r).run(someOp())).toEqual({ kind: 'binary', state: { kind: 'mismatch' } });
  });

  it('answers binary unmeasured for a binary that is a symbolic link, and runs nothing', async () => {
    const r = await rig('process.stdout.write("{}");');
    renameSync(r.bin, `${r.bin}.real`);
    symlinkSync(`${r.bin}.real`, r.bin);
    const res = await makeRunner(r).run(someOp());
    expect(res.kind).toBe('binary');
    if (res.kind === 'binary') expect(res.state.kind).toBe('unmeasured');
    expect(existsSync(r.record)).toBe(false);
  });
});

describe('the call directory is removed on every path', () => {
  it('when the spawn answers not-started (the host throws)', async () => {
    const r = await rig('process.stdout.write("{}");');
    const seen: string[] = [];
    const host: StdinSpawnHost = {
      signals: osConstants.signals,
      spawn: (file, args) => {
        seen.push(args[args.indexOf('-C') + 1]!);
        throw new Error('cannot start');
      },
    };
    const res = await makeRunner(r, { host }).run(someOp());
    expect(res).toEqual({ kind: 'not-started' });
    expect(seen).toHaveLength(1);
    expect(path.dirname(seen[0]!)).toBe(path.join(r.slot, 'tmp'));
    expect(existsSync(seen[0]!)).toBe(false);
  });

  it('answers not-started, never a throw, when the call directory cannot be made, and spawns nothing', async () => {
    const r = await rig('process.stdout.write("{}");');
    const spawned: string[] = [];
    const host: StdinSpawnHost = { signals: osConstants.signals, spawn: (file) => { spawned.push(file); throw new Error('unreached'); } };
    rmSync(path.join(r.slot, 'tmp'), { recursive: true, force: true });
    writeFileSync(path.join(r.slot, 'tmp'), '');
    await expect(makeRunner(r, { host }).run(someOp())).resolves.toEqual({ kind: 'not-started' });
    expect(spawned).toEqual([]);
  });

  it('when the binary cannot be executed: the env program answers an exit code, not not-started (measured)', async () => {
    const r = await rig('process.stdout.write("{}");');
    const runner = makeRunner(r);
    ranOf(await runner.run(someOp()));
    chmodSync(r.bin, 0o600);
    const seen: string[] = [];
    const wrapped: StdinSpawnHost = {
      signals: osConstants.signals,
      spawn: (file, args, options) => { seen.push(args[args.indexOf('-C') + 1]!); return REAL_HOST.spawn(file, args, options); },
    };
    const r2 = makeRunner(r, { host: wrapped });
    const res = await r2.run(someOp());
    // The binary check reads a mode with no group or other write bit as measured, so the runner reached the spawn.
    expect(res.kind).toBe('ran');
    if (res.kind === 'ran') {
      expect(res.run.exit).not.toBe(0);
      expect(res.run.exit).not.toBeNull();
      expect(res.run.stdout).toBe('');
    }
    expect(seen).toHaveLength(1);
    expect(existsSync(seen[0]!)).toBe(false);
  });

  it('when a run is stopped at the bound', async () => {
    const r = await rig('setTimeout(() => {}, 60000);');
    const res = ranOf(await makeRunner(r, { boundMs: 200 }).run(someOp()));
    expect(res.run.timedOut).toBe(true);
    expect(existsSync(recordOf(r.record).cwd)).toBe(false);
  }, 30_000);
});
