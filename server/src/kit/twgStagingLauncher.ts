// The first process of the test box's unit `ccrc-testbox-twg-staging.service` (Kit wave 23 PR B, slice 4; spec
// docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 5.3). L4 delivery, context C12 (Kit). An ENTRY POINT of its own: it starts
// `twgStagingProgram.ts` under `strace`, waits for it, reads the trace and prints the one report on standard output, and nothing else there.
//
// A STOP. `strace` lets no stop through to what it traces, and it would not see the end of a program that was killed beside it. So the
// system manager signals this process alone, and this process closes the program's standard input, which the program takes as its stop. If
// this process dies, that input closes too.
import { createReadStream, existsSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { boundedStdinSpawn, type StdinSpawnHost } from '../../../shared/spawn.mjs';
import { TWG_MANIFEST } from '../../../shared/twgManifest.js';
import {
  isTwgReportHost, readTwgStagingInput, readTwgStagingUnitReport, twgHoldsEntered, TWG_SITE_WORD, type TwgStagingStart, type TwgStagingTrace, type TwgStagingUnitReport,
} from '../../../shared/twgStaging.js';
import { twgRunDigestOf } from './twgPolicy.js';
import { TWG_DRAIN_MS, TWG_KILL_GRACE_MS, TWG_MAX_STDOUT_BYTES } from './twgRunner.js';
import { partOf, SPAWN_HOST, STAGING_REPORT, STAGING_SLOTS, STAGING_STATE, startedOn, type TwgStagingMeasured } from './twgStagingProgram.js';
import { makeTwgTraceReader, TWG_TRACE_OPTIONS, type TwgTraceSeen } from './twgTrace.js';

const TRACE = 'trace';
/** How long the program and `strace` may take once told to stop: short of the unit's 60 seconds, so that a report still leaves. */
const STOP_MS = 52_000;
/** The whole run's bound, past the unit's own 30 minutes, which ends it first. */
const RUN_MS = 32 * 60_000;

/** Runs the program under the trace. Settles when `strace` has ended, or never started. */
async function traced(args: readonly string[], runtime: string): Promise<void> {
  const env = { PATH: process.env['PATH'] ?? '/usr/bin:/bin', LANG: 'C.UTF-8', RUNTIME_DIRECTORY: runtime };
  let pid: number | undefined;
  const watched: StdinSpawnHost = {
    signals: SPAWN_HOST.signals,
    spawn: (f, a, o) => {
      const child = SPAWN_HOST.spawn(f, a, o);
      pid = child.pid;
      // The program's own lines go to the journal as it writes them.
      child.stderr?.on('data', (b) => { process.stderr.write(b); });
      return child;
    },
  };
  let late: NodeJS.Timeout | undefined;
  const stdinUntil = new Promise<void>((stop) => {
    for (const s of ['SIGTERM', 'SIGINT'] as const) process.on(s, () => {
      stop();
      late ??= setTimeout(() => { if (pid !== undefined) try { process.kill(-pid, 'SIGKILL'); } catch { /* it has ended */ } }, STOP_MS);
    });
  });
  await boundedStdinSpawn(watched, 'strace', [...TWG_TRACE_OPTIONS, '-o', path.join(runtime, TRACE), '--', process.execPath, ...args], null, {
    env, timeoutMs: RUN_MS, killGraceMs: TWG_KILL_GRACE_MS, maxOutputBytes: TWG_MAX_STDOUT_BYTES, drainMs: TWG_DRAIN_MS, stdinUntil,
  });
  clearTimeout(late);
}

/** The trace's four facts, or `unreadable` for a file that is not there. */
async function seenIn(runtime: string): Promise<TwgTraceSeen> {
  const at = [...new Set([runtime, realpathSync(runtime)])];
  const reader = makeTwgTraceReader({
    inside: at.map((d) => path.join(d, STAGING_SLOTS)), own: at.flatMap((d) => [STAGING_STATE, STAGING_REPORT].flatMap((f) => [path.join(d, f), path.join(d, partOf(f))])), cwd: process.cwd(),
  });
  try { for await (const line of createInterface({ input: createReadStream(path.join(runtime, TRACE)), crlfDelay: Infinity })) reader.line(line); } catch { return { state: 'unreadable', hosts: [], unnamed: 0, outside: 0 }; }
  return reader.end();
}

/** The hosts as a report writes them. A name outside its grammar, or one that repeats an entered value, is counted as unnamed. */
export function twgTraceMasked(seen: TwgStagingTrace, start: TwgStagingStart): TwgStagingTrace {
  const hosts = seen.hosts.map((h) => (h === start.site ? TWG_SITE_WORD : h));
  const said = hosts.filter((h) => isTwgReportHost(h) && !twgHoldsEntered([h], start));
  return { ...seen, hosts: said, unnamed: seen.unnamed + hosts.length - said.length };
}

/** The report of a run whose trace never started, so nothing ran. */
const nothing = (): TwgStagingMeasured => ({
  v: 1, manifest: TWG_MANIFEST.id, sha256: TWG_MANIFEST.release.sha256, runDigest: twgRunDigestOf(), signIn: { completed: false, sites: null, scopes: null, processLeft: false },
  slot: [], calls: [], cursors: [], errors: null, refresh: null, skills: null, logout: [],
});

/** The entry: `<store> <input>`, handed on to the program, and the runtime directory from the system manager. */
export async function main(argv: readonly string[], runtime: string | undefined): Promise<number> {
  const note = (line: string): void => { process.stderr.write(`ccrc-twg-staging: ${line}\n`); };
  const input = argv[1];
  if (runtime === undefined || !path.isAbsolute(runtime) || runtime.includes(':') || argv.length !== 2 || input === undefined) {
    note('usage: twgStagingLauncher <store> <input>, with a runtime directory');
    return 2;
  }
  // The trace names what the program was started with, so nobody else reads it.
  process.umask(0o077);
  let start: TwgStagingStart | null = null;
  try { start = readTwgStagingInput(readFileSync(input, 'utf8')); } catch { /* said below */ }
  if (start === null) { note('the entered values cannot be read'); return 1; }

  await traced([path.join(path.dirname(fileURLToPath(import.meta.url)), 'twgStagingProgram.js'), ...argv], runtime);
  // The program shows its first step before it does anything else.
  const ran = existsSync(path.join(runtime, STAGING_STATE));
  let measured: unknown = null;
  try { measured = ran ? JSON.parse(readFileSync(path.join(runtime, STAGING_REPORT), 'utf8')) : nothing(); } catch { /* it left none */ }
  if (typeof measured !== 'object' || measured === null) { note('the program left no report'); return 1; }
  const trace: TwgStagingTrace = ran ? twgTraceMasked(await seenIn(runtime), start) : { state: 'not-started', hosts: [], unnamed: 0, outside: 0 };
  const report: TwgStagingUnitReport | null = readTwgStagingUnitReport({ ...measured, trace }, start);
  if (report === null) { note('the report holds something no report may hold'); return 1; }
  process.stdout.write(`${JSON.stringify(report)}\n`);
  return 0;
}

if (startedOn(import.meta.url, process.argv[1])) void main(process.argv.slice(2), process.env['RUNTIME_DIRECTORY']).then((code) => { process.exitCode = code; });
