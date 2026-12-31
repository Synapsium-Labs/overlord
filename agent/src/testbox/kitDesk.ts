// Context C12 Kit, L4 (Kit W25, Task 4; plan docs/superpowers/plans/2026-12-18-kit-w25-install.md, decisions 8 and 11). The test box's
// kit desk: the entry point of the `kit.submit` and `kit.act` frames, mirroring `captureDesk.ts`. It decides nothing about a package
// (`kitFetch.ts` runs the fetch and the shared decider judges the tree); it keeps the one-at-a-time rule, the role refusal, the two
// acts and the reaper.
//
// A submission is answered with `kit.state` frames: `refused` (`not-test-box`, `box-busy`: nothing ran), or `running` and then one
// `ended` carrying the check or a refusal. The acts (decision 11): `release` hashes the install's `package.tar` and, only when the
// hash is the one the server was told, writes `released` (the 64-hex hash and one newline: the bytes the fleet box's pull compares);
// `drop` removes the install's directory. Either answers `absent` when the directory, or for a release the tar, is gone.
//
// The reaper (decision 8, run every `KIT_REAP_EVERY_MS` by the entry point): an unreleased install goes `KIT_INSTALL_TTL_MS` after its
// `checked-at`, a released one `KIT_BOX_KEEP_MS` after it (the backstop for a drop that never arrived), a directory with no readable
// `checked-at` `KIT_BOX_KEEP_MS` after its mtime. Every removal is of `<root>/captures/kit/<all-hex id>` and nothing else.
import { createHash } from 'node:crypto';
import { chmodSync, createReadStream, lstatSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  KIT_INSTALL_TTL_MS, type KitActedFrame, type KitActFrame, type KitInstallSource, type KitStateFrame, type KitSubmit,
} from '../../../shared/kitInstall.js';
import { KIT_INSTALL_ID_RE, kitDirsRoot, kitInstallDir } from './kitFetch.js';
import type { ProbeRole } from './probes.js';

export type KitState = KitStateFrame;
export type KitAct = KitActFrame;
export type KitActed = KitActedFrame;

/** A released install is kept this long after its check (the server drops it after `stored`; this is the backstop). */
export const KIT_BOX_KEEP_MS = 26 * 3_600_000;
/** How often the service looks for installs to reap. */
export const KIT_REAP_EVERY_MS = 60_000;

export interface KitDeskDeps {
  readonly role: ProbeRole;
  /** The fetch (`kitFetch.ts#runKitFetch`, with its deps bound): answers an `ended` state, never rejects for a refusal. */
  readonly run: (installId: string, source: KitInstallSource) => Promise<KitStateFrame>;
  /** `CCRC_TESTBOX_ROOT`. */
  readonly root: string;
  /** The box is another act's alone (the Atlassian CLI's staging run); absent, never. */
  readonly held?: () => boolean;
}

const state = (installId: string, s: KitStateFrame['state'], refusal: KitStateFrame['refusal'] = null): KitStateFrame =>
  ({ t: 'kit.state', installId, state: s, refusal, detail: null, check: null });

/** The decimal epoch milliseconds a `checked-at` file holds (one line), or null when it is not that. */
export function readCheckedAt(file: string): number | null {
  try {
    if (!lstatSync(file).isFile()) return null;
    const m = /^(\d{1,16})\n$/.exec(readFileSync(file, 'utf8'));
    return m === null ? null : Number(m[1]);
  } catch { return null; }
}

/** What a path is, no link followed. ABSENT (ENOENT, or ENOTDIR on the way) is `null`; any other failure (a permission, an I/O
 *  error) is NOT absence and is thrown, so no caller reads "could not be measured" as "gone". */
function lstatOrAbsent(p: string): ReturnType<typeof lstatSync> | null {
  try { return lstatSync(p); } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'ENOTDIR') return null;
    throw e;
  }
}
const isRegularFile = (p: string): boolean => lstatOrAbsent(p)?.isFile() === true;
const isRealDir = (p: string): boolean => lstatOrAbsent(p)?.isDirectory() === true;

/** An act the box could not carry out or measure (a stat, a hash or a write failed for a reason other than absence): there is no
 *  honest outcome word for it, so `act` rejects with this and the service answers nothing (see `service.ts#kitAct`). */
export class KitActFailed extends Error {}

function sha256Of(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', (b) => h.update(b)).on('error', reject).on('end', () => resolve(h.digest('hex')));
  });
}

export class KitDesk {
  private running: string | null = null;

  constructor(private readonly d: KitDeskDeps) {}

  /** No fetch is in progress (a drain waits for it). */
  idle(): boolean { return this.running === null; }

  submit(f: KitSubmit, send: (s: KitState) => void): void {
    if (this.d.role !== 'test-box') { send(state(f.installId, 'refused', 'not-test-box')); return; }
    if (this.running !== null || this.d.held?.() === true) { send(state(f.installId, 'refused', 'box-busy')); return; }
    this.running = f.installId;
    send(state(f.installId, 'running'));
    this.d.run(f.installId, f.source)
      .catch((e: unknown): KitStateFrame => ({
        t: 'kit.state', installId: f.installId, state: 'ended', refusal: 'fetch-failed',
        detail: `the fetch failed: ${e instanceof Error ? e.message : String(e)}`.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 1000), check: null,
      }))
      .then((s) => { this.running = null; send(s); }, () => { this.running = null; });
  }

  /** `kit.act`: a release or a drop, answered with `kit.acted`. `absent` is only ever absence (ENOENT), or the install this desk is
   *  fetching right now (the same install the reaper leaves alone: nothing is released or dropped under a running fetch). Any
   *  other failure rejects with `KitActFailed`. */
  async act(f: KitAct): Promise<KitActed> {
    const acted = (outcome: KitActed['outcome']): KitActed => ({ t: 'kit.acted', installId: f.installId, act: f.act, outcome });
    if (!KIT_INSTALL_ID_RE.test(f.installId) || f.installId === this.running) return acted('absent');
    try {
      const dir = kitInstallDir(this.d.root, f.installId);
      if (!isRealDir(dir)) return acted('absent');
      if (f.act === 'drop') { rmSync(dir, { recursive: true, force: true }); return acted('done'); }
      const tar = path.join(dir, 'package.tar');
      if (!isRegularFile(tar)) return acted('absent');
      const hash = await sha256Of(tar);
      if (f.tarSha256 === null || hash !== f.tarSha256) return acted('mismatch');
      const released = path.join(dir, 'released');
      writeFileSync(released, `${hash}\n`, { mode: 0o640 });
      chmodSync(released, 0o640);
      return acted('done');
    } catch (e) {
      throw new KitActFailed(`kit ${f.act} of ${f.installId} failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** Remove the installs whose time has come (see the header). Each removal is in its own try: one failure stops no other. */
  reap(now: number): void {
    const base = kitDirsRoot(this.d.root);
    let names: string[];
    try { names = readdirSync(base); } catch { return; }
    for (const name of names) {
      if (!KIT_INSTALL_ID_RE.test(name) || name === this.running) continue;
      const dir = path.join(base, name);
      try {
        if (!isRealDir(dir)) continue;
        const at = readCheckedAt(path.join(dir, 'checked-at'));
        const kept = isRegularFile(path.join(dir, 'released')) ? KIT_BOX_KEEP_MS : KIT_INSTALL_TTL_MS;
        const from = at ?? lstatSync(dir).mtimeMs;
        const limit = at === null ? KIT_BOX_KEEP_MS : kept;
        if (now - from > limit) rmSync(kitInstallDir(this.d.root, name), { recursive: true, force: true });
      } catch (e) {
        console.warn(`ccrc-testbox: kit install ${name} not reaped: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
}
