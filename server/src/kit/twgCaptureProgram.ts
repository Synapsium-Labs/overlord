// The Atlassian CLI's capture program (Kit wave 23 PR B, slice 3; spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md,
// sections 3.3, 4.1 and 5.1). Context C12 Kit. An ENTRY POINT of its own, never imported by the server: the test box's unit
// `ccrc-testbox-twg-capture.service` runs it compiled, from the box's own release, as a user that owns nothing else, with no network.
//
// WHY IT IS A SERVER FILE (legitimately different, as `../inject/deliveryDrive.ts` is): it runs the binary under the server's own
// environment and command builders (`twgPolicy.ts#twgEnvOf`, `#twgExecOf`), so what is recorded is what the server will run.
//
// Its one argument is the directory the service keeps checked binaries in; the binary is `<that>/<manifest id>/twg`. Its SHA-256 is held
// to the pin before EVERY run. It runs three things: `skills install --yes`, `help describe` over the manifest's own paths, and one
// command under a policy file that asks for a newer release. The vendor's scratch home is this unit's private temporary directory.
//
// It leaves, in the unit's runtime directory: `out/skills/…` and, last, `out/record.json`; or `reason`, one line, and an exit other than 0.
// Whatever an earlier run left there is removed first. The service reads all of it as untrusted (`agent/src/testbox/twgPackage.ts`).
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, copyFileSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UPDATE_SPAWN_DRAIN_MS } from '../../../shared/agent-protocol.js';
import { KIT_INSTALL_MAX_BYTES, KIT_INSTALL_MAX_FILES } from '../../../shared/kitCheck.js';
import { boundedSpawn } from '../../../shared/spawn.mjs';
import { TWG_MANIFEST } from '../../../shared/twgManifest.js';
import { twgDescribeArgvs, twgLeavesOf, twgUpgradeOf, twgUpgradeSeed } from './twgContract.js';
import { twgEnvOf, twgExecOf } from './twgPolicy.js';

export interface CaptureInput {
  /** The directory of checked binaries, by manifest id. */
  readonly store: string;
  /** The unit's runtime directory: what the service reads. */
  readonly runtime: string;
  /** Where the vendor's scratch home is made, and removed after. */
  readonly scratch: string;
  readonly manifest: string;
  readonly sha256: string;
  /** The paths whose contract is recorded. */
  readonly paths: readonly string[];
}

/** The longest one run of the binary may take. Four or five runs stay within the unit's five minutes. CHOSEN, not measured. */
export const TWG_CAPTURE_RUN_MS = 45_000;
/** A command that asks the service for something, so the update policy is heeded before anything else is. */
const UPGRADE_PROBE = ['jira', 'project', 'list', '-o', 'json'] as const;

function sha256Of(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', (b) => h.update(b)).on('error', reject).on('end', () => resolve(h.digest('hex')));
  });
}

/** The regular files of a directory copied out, readable by the service. A link is left behind; anything else refuses, unopened. */
function copyPlain(from: string, to: string, seen: { files: number; bytes: number }): void {
  mkdirSync(to, { recursive: true });
  chmodSync(to, 0o755);
  for (const name of readdirSync(from)) {
    const src = path.join(from, name);
    const st = lstatSync(src);
    seen.files += 1;
    seen.bytes += st.isFile() ? st.size : 0;
    if (seen.files > KIT_INSTALL_MAX_FILES || seen.bytes > KIT_INSTALL_MAX_BYTES) throw new Error('the skills are over the install\'s limits');
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) copyPlain(src, path.join(to, name), seen);
    else if (st.isFile()) { copyFileSync(src, path.join(to, name)); chmodSync(path.join(to, name), 0o644); }
    else throw new Error('the skills hold something that is neither a file nor a folder');
  }
}

function jsonOf(text: string | null): unknown {
  try { return JSON.parse(text ?? '') as unknown; } catch { return undefined; }
}

/** One capture: writes `out/` under the runtime directory, or throws with the reason. */
export async function captureProgram(i: CaptureInput): Promise<void> {
  const out = path.join(i.runtime, 'out');
  rmSync(out, { recursive: true, force: true });
  rmSync(path.join(i.runtime, 'reason'), { force: true });
  const binary = path.join(i.store, i.manifest, 'twg');
  const slot = mkdtempSync(path.join(i.scratch, 'twg-capture-'));
  try {
    const call = path.join(slot, 'tmp');
    for (const d of ['home', 'config', 'cache', 'tmp']) mkdirSync(path.join(slot, d), { mode: 0o700 });
    const env = twgEnvOf(slot, call);
    const run = async (what: string, argv: readonly string[]): Promise<{ exit: number; stdout: string | null; stderr: string }> => {
      if (await sha256Of(binary) !== i.sha256) throw new Error('the binary is not the pinned one');
      const x = twgExecOf(binary, env, call, argv);
      const r = await boundedSpawn({ spawn, signals: os.constants.signals }, x.file, x.argv, { env: {}, timeoutMs: TWG_CAPTURE_RUN_MS, drainMs: UPDATE_SPAWN_DRAIN_MS });
      if (r.killed) throw new Error(`${what} passed its time bound`);
      return { exit: r.code, stdout: r.stdout, stderr: r.stderr };
    };

    const installed = await run('skills install', ['skills', 'install', '--yes']);
    if (installed.exit !== 0) throw new Error(`skills install ended ${installed.exit}`);

    const answers: unknown[] = [];
    for (const argv of twgDescribeArgvs(i.paths)) {
      const r = await run('help describe', argv);
      if (r.exit !== 0) throw new Error(`help describe ended ${r.exit}`);
      const v = jsonOf(r.stdout);
      if (v === undefined) throw new Error('help describe answered no JSON, or more of it than this program reads');
      answers.push(v);
    }
    const read = twgLeavesOf(answers, i.paths);
    if (!read.ok) throw new Error(read.why);

    // Last, because it leaves a policy behind that refuses every command.
    const policy = path.join(slot, 'config', 'install.json');
    let held: unknown = null;
    try { held = jsonOf(readFileSync(policy, 'utf8')); } catch { /* twg has not written one: the seed is the whole file */ }
    writeFileSync(policy, `${JSON.stringify(twgUpgradeSeed(held))}\n`, { mode: 0o600 });
    const refused = await run('the upgrade probe', UPGRADE_PROBE);
    const upgrade = twgUpgradeOf({ exit: refused.exit, stdout: refused.stdout ?? '', stderr: refused.stderr }, [binary, slot]);

    copyPlain(path.join(slot, 'config', 'skills'), path.join(out, 'skills'), { files: 0, bytes: 0 });
    chmodSync(out, 0o755);
    writeFileSync(path.join(out, 'record.json'), `${JSON.stringify({ leaves: read.leaves, upgrade })}\n`, { mode: 0o644 });
  } finally { rmSync(slot, { recursive: true, force: true }); }
}

/** The entry: `<store>` as the one argument, the runtime directory from the system manager. */
export async function main(argv: readonly string[], runtime: string | undefined): Promise<number> {
  if (runtime === undefined || !path.isAbsolute(runtime) || runtime.includes(':')) { process.stderr.write('ccrc-twg-capture: no runtime directory\n'); return 2; }
  const [store, ...rest] = argv;
  try {
    if (store === undefined || !path.isAbsolute(store) || rest.length > 0) throw new Error('usage: twgCaptureProgram <store>');
    await captureProgram({
      store, runtime, scratch: os.tmpdir(), manifest: TWG_MANIFEST.id, sha256: TWG_MANIFEST.release.sha256,
      paths: Object.values(TWG_MANIFEST.ops).map((o) => o.path.join(' ')),
    });
    return 0;
  } catch (e) {
    // The reason is this program's own sentence, or an error's code: never what the vendor's binary printed.
    const code = (e as NodeJS.ErrnoException).code;
    const why = code === undefined && e instanceof Error ? e.message : `a file could not be read or written (${String(code)})`;
    process.stderr.write(`ccrc-twg-capture: ${why}\n`);
    try { writeFileSync(path.join(runtime, 'reason'), `${why}\n`, { mode: 0o644 }); } catch { /* the exit says it failed */ }
    return 1;
  }
}

/** Whether node was started on this file. The unit names it through the box's `installed` link, so the link is followed. */
function startedHere(program: string | undefined): boolean {
  try { return program !== undefined && realpathSync(program) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
}

if (startedHere(process.argv[1])) {
  void main(process.argv.slice(2), process.env['RUNTIME_DIRECTORY']).then((code) => { process.exitCode = code; });
}
