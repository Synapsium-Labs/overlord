// Kit wave 23, Task 6: the fixture `twg` binary for the sign-in tests. A small Node script under the test's own temp slot that
// prints wave 22's measured device prompt under a pty and records what it saw (stdin, environment, working directory, pid) to a
// record file. Fixture codes only; no real address of any account is involved.
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ensureTwgSlot, twgBinaryPathOf } from '../src/kit/twgBinary.js';

export const FIXTURE_VERSION = '9.9.9';

/** `stubborn` starts a child in its own process group that ignores SIGTERM and SIGHUP; the leader itself dies on either. `refused`
 *  prints plain error text and no prompt, and exits 1. */
export type FixtureScenario = 'trigger' | 'timeout' | 'sleep' | 'silent' | 'stubborn' | 'refused';

export interface FixtureOptions {
  scenario: FixtureScenario;
  /** The "Visit:" line's address, when not the activation page. */
  visit?: string;
  /** The "Code:" line's code, when not the fixture's own. */
  code?: string;
}

export interface FixtureRig {
  slot: string;
  record: string;
  trigger: string;
  pin: { version: string; sha256: string };
}

export const FIXTURE_CODE = 'ABCD-EFGH';
export const FIXTURE_URL = `https://auth.atlassian.com/oauth/activate?user_code=${FIXTURE_CODE}`;

export const sha256Of = (b: string): string => createHash('sha256').update(b).digest('hex');

/** The fixture binary's text. The configuration is written into the script, so nothing is read from the environment. */
export function fixtureScript(cfg: FixtureOptions & { record: string; trigger: string }): string {
  return [
    `#!${process.execPath}`,
    `const fs = require('node:fs');`,
    `const cfg = ${JSON.stringify({ visit: FIXTURE_URL, code: FIXTURE_CODE, ...cfg })};`,
    `const rec = { pid: process.pid, env: process.env, cwd: process.cwd(), stdin: '' };`,
    `const save = () => fs.writeFileSync(cfg.record, JSON.stringify(rec));`,
    `save();`,
    // The child says it is ready only once its handlers stand, and ends by itself after 30 s, so a failing case leaves none behind.
    `if (cfg.scenario === 'stubborn') {`,
    `  const child = "process.on('SIGTERM', () => {}); process.on('SIGHUP', () => {}); setTimeout(() => process.exit(0), 30000);"`,
    `    + "require('node:fs').writeFileSync(process.argv[1], String(process.pid));";`,
    `  require('node:child_process').spawn(process.execPath, ['-e', child, cfg.record + '.child'], { stdio: 'ignore' });`,
    `}`,
    `if (cfg.scenario === 'refused') {`,
    `  process.stderr.write('error: the fixture will not sign in\\n');`,
    `  process.exit(1);`,
    `} else if (cfg.scenario === 'silent') { setInterval(() => {}, 1000); } else {`,
    `  process.stdout.write('Visit: ' + cfg.visit + '\\n');`,
    `  process.stdout.write('Code: ' + cfg.code + '\\n');`,
    `  process.stdout.write('Open in browser? [Y/n] ');`,
    `  process.stdin.setEncoding('utf8');`,
    `  process.stdin.on('data', (d) => { rec.stdin += d; save(); });`,
    `  if (cfg.scenario === 'timeout') {`,
    `    setTimeout(() => { process.stdout.write('\\n[login_timeout]\\n'); process.exit(1); }, 400);`,
    `  } else if (cfg.scenario === 'trigger') {`,
    `    setInterval(() => { if (fs.existsSync(cfg.trigger)) process.exit(0); }, 50);`,
    `  } else { setInterval(() => {}, 1000); }`,
    `}`,
    '',
  ].join('\n');
}

/** Makes the slot, writes the fixture binary 0700 at the place the pin names, and answers the rig. */
export async function placeFixture(slot: string, opts: FixtureOptions): Promise<FixtureRig> {
  const made = await ensureTwgSlot(slot);
  if (!made.ok) throw new Error(`fixture slot refused: ${made.why}`);
  const record = path.join(slot, 'fixture-record.json');
  const trigger = path.join(slot, 'fixture-trigger');
  const text = fixtureScript({ ...opts, record, trigger });
  const file = twgBinaryPathOf(slot, FIXTURE_VERSION);
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(file, text, { mode: 0o700 });
  chmodSync(file, 0o700);
  return { slot, record, trigger, pin: { version: FIXTURE_VERSION, sha256: sha256Of(text) } };
}

export interface FixtureRecord { pid: number; env: Record<string, string>; cwd: string; stdin: string }

export const recordOf = (rig: FixtureRig): FixtureRecord | null =>
  existsSync(rig.record) ? (JSON.parse(readFileSync(rig.record, 'utf8')) as FixtureRecord) : null;

/** The `stubborn` scenario's child, once it says it is ready. */
export const childPidOf = (rig: FixtureRig): number | null => {
  const file = `${rig.record}.child`;
  return existsSync(file) ? Number(readFileSync(file, 'utf8')) || null : null;
};

/** Polls `fn` until it answers a value that is not undefined/false/null, or fails after `ms`. */
export async function until<T>(fn: () => T | Promise<T>, ms = 8000, what = 'condition'): Promise<NonNullable<T>> {
  const end = Date.now() + ms;
  for (;;) {
    let v: T | undefined;
    try { v = await fn(); } catch { v = undefined; }
    if (v !== undefined && v !== null && v !== false) return v as NonNullable<T>;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 25));
  }
}

export const pidGone = (pid: number): boolean => {
  try { process.kill(pid, 0); return false; } catch { return true; }
};
