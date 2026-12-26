// Context C12 Kit, L4 (Kit wave 23 PR B, slice 3; spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, sections 3.2 to 4.2
// and 5.1): one capture of the Atlassian CLI's pinned release, in order. It refuses another manifest, asks the system manager whether this
// box has the capture unit at all, checks the release (`twgRelease.ts`), keeps the checked binary, runs the unit, and hands the files of
// the package on (`twgPackage.ts`). Nothing is fetched before the unit is known to be there.
//
// The checked binary stays at `<root>/twg/<manifest>/twg`, outside the install that expires, until a capture for another manifest
// replaces it. The capture program checks its SHA-256 again before every run.
import { chmodSync, lstatSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import type { KitTwgRecord } from '../../../shared/kitInstall.js';
import { KIT_TWG_MANIFEST_RE } from '../../../shared/kitInstall.js';
import type { Exec } from './exec.js';
import { Refuse } from './kitRefuse.js';
import { units, type SystemManager } from './systemd.js';
import { readCaptureOutput, readCaptureReason, twgPackageFiles, type PackageFile } from './twgPackage.js';
import { checkTwgRelease, type TwgReleaseDeps } from './twgRelease.js';

/** What a service needs to capture the release. Absent from a service that is not wired for it. */
export interface TwgDeps extends TwgReleaseDeps {
  /** This release's manifest id. A console on another one is refused. */
  readonly manifest: string;
  readonly sys: Pick<SystemManager, 'loaded'>;
  /** Run the capture unit over the checked binary and answer the directory it left (`unitCapture`). */
  readonly capture: (checkedBinary: string) => Promise<string>;
}

/** Where the checked binaries stand, under the box's root. The installer makes it, the service's own. */
export const twgStoreDir = (root: string): string => path.join(root, 'twg');
export const checkedTwgOf = (root: string, manifest: string): string => path.join(twgStoreDir(root), manifest, 'twg');

/** Whether the box holds a checked binary for this manifest. Its bytes are checked by the program that runs it. */
export function holdsCheckedTwg(root: string, manifest: string): boolean {
  try { return lstatSync(checkedTwgOf(root, manifest)).isFile(); } catch { return false; }
}

/** Keep a checked binary in its own place, readable by the capture's user and writable by nobody, and drop any other manifest's. */
function keepChecked(root: string, manifest: string, binary: string): string {
  const store = twgStoreDir(root);
  const file = checkedTwgOf(root, manifest);
  const dir = path.dirname(file);
  mkdirSync(dir, { recursive: true });
  chmodSync(dir, 0o755);
  chmodSync(binary, 0o555);
  renameSync(binary, file);
  for (const other of readdirSync(store)) {
    if (other !== manifest && KIT_TWG_MANIFEST_RE.test(other)) rmSync(path.join(store, other), { recursive: true, force: true });
  }
  return file;
}

/** The capture unit's runtime directory (`RuntimeDirectory=` in its unit file): `out/` once it succeeded, `reason` when it did not. */
export const TWG_CAPTURE_RUNTIME = '/run/ccrc-testbox-twg-capture';

/** `TwgDeps.capture` over the system manager: start the unit, wait for its end, and answer its output directory. */
export function unitCapture(sys: Pick<SystemManager, 'run'>, runtime: string = TWG_CAPTURE_RUNTIME): (checkedBinary: string) => Promise<string> {
  return async () => {
    const end = await sys.run(units.twgCapture());
    if (end.exit !== 0) {
      const why = readCaptureReason(path.join(runtime, 'reason'));
      throw new Refuse('fetch-failed', `the capture unit ended ${end.exit} (${end.result})${why === null ? '' : `: ${why}`}`);
    }
    return path.join(runtime, 'out');
  };
}

export interface TwgCaptured {
  readonly files: readonly PackageFile[];
  readonly record: KitTwgRecord;
}

/** One capture. `dir` is the install's own directory, made and removed by the caller. */
export async function captureTwg(d: TwgDeps, tar: Exec, root: string, dir: string, manifest: string, signal: AbortSignal): Promise<TwgCaptured> {
  if (manifest !== d.manifest) throw new Refuse('twg-release-mismatch', `the console asked for ${manifest}, and this box's release pins ${d.manifest}: update both to one release`);
  const loaded = await d.sys.loaded(units.twgCapture());
  if (loaded === null) throw new Refuse('fetch-failed', 'the system manager did not say whether this box has the capture unit');
  if (!loaded) throw new Refuse('twg-box-not-applied', 'this box has no capture unit yet: Apply release installs it');
  const checking = path.join(dir, 'release');
  const file = keepChecked(root, d.manifest, await checkTwgRelease(d, tar, checking, signal));
  rmSync(checking, { recursive: true, force: true });
  if (signal.aborted) throw new Refuse('fetch-failed', 'the fetch passed its time bound');
  const { files, measured } = readCaptureOutput(await d.capture(file));
  return { files: twgPackageFiles(files), record: { v: 1, manifest: d.manifest, version: d.release.version, sha256: d.release.sha256, ...measured } };
}
