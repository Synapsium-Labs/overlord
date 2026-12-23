// L3 adapter, context C12 (Kit): the twg slot and the binary's check (Kit wave 23, Task 4; plan
// docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md, Point 2). The slot is the one directory the binary's home, config,
// cache, scratch and installed builds live in: ccrc's own, this process's alone. This file makes the slot safe to use, measures
// what stands in it, and places the pinned build from an address the caller names (Task 5: the address is pinned by PR B's
// release check, never guessed, so nothing in PR A calls the placement).
//
// Every answer keeps its distinctions: an absent binary (`unplaced`), one whose bytes are not the pin's (`mismatch`) and one
// that could not be measured, or is not safe to run (`unmeasured`, with a reason word), are three kinds. A directory or binary
// that exists is never repaired here: a wrong mode or owner is refused, not changed.
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { chmod, lstat, mkdir, open, rename, rm } from 'node:fs/promises';
import path from 'node:path';

/** The slot's directory under the ccrc directory. */
export const twgSlotOf = (ccrcDir: string): string => path.join(ccrcDir, 'kit-twg');

/** The pinned version's binary inside the slot. */
export const twgBinaryPathOf = (slot: string, version: string): string => path.join(slot, 'bin', version, 'twg');

/** The slot's own directories, in the order they are made. */
const SLOT_SUBDIRS = ['home', 'config', 'cache', 'tmp', 'bin'] as const;

/** The word for what is wrong with an existing directory, or null when it is ours and private. */
async function directoryRefusal(p: string): Promise<string | null> {
  let st;
  try { st = await lstat(p); } catch (e) { return `unreadable-${errWord(e)}`; }
  if (st.isSymbolicLink()) return 'symlink';
  if (!st.isDirectory()) return 'not-directory';
  if (st.uid !== process.getuid!()) return 'foreign-owner';
  if ((st.mode & 0o077) !== 0) return 'loose-mode';
  return null;
}

const errWord = (e: unknown): string => {
  const c = (e as NodeJS.ErrnoException | null)?.code;
  return typeof c === 'string' && /^[A-Z0-9_]{1,16}$/.test(c) ? c.toLowerCase() : 'error';
};

/** Makes one directory at 0700 when absent, and checks it either way. A directory that already exists is judged and never changed. */
async function ensureDirectory(p: string): Promise<string | null> {
  let exists = true;
  try { await lstat(p); } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') return `unreadable-${errWord(e)}`;
    exists = false;
  }
  if (!exists) {
    try {
      await mkdir(p, { mode: 0o700 });
      // The umask may have narrowed the mode; widening to exactly 0700 is safe for a directory this call just made.
      await chmod(p, 0o700);
    } catch (e) {
      // A directory made between the lstat and the mkdir is another's: judged below like any existing one.
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') return `unwritable-${errWord(e)}`;
    }
  }
  return directoryRefusal(p);
}

/** Makes the slot and its five directories, each 0700, or refuses with a reason word: one of them a symbolic link or a
 *  non-directory, another user's, or with a group or other permission bit. Never changes what already exists. */
export async function ensureTwgSlot(slot: string): Promise<{ ok: true } | { ok: false; why: string }> {
  try { await mkdir(path.dirname(slot), { recursive: true }); } catch (e) { return { ok: false, why: `unwritable-${errWord(e)}` }; }
  for (const p of [slot, ...SLOT_SUBDIRS.map((d) => path.join(slot, d))]) {
    const why = await ensureDirectory(p);
    if (why !== null) return { ok: false, why };
  }
  return { ok: true };
}

export type TwgBinaryState =
  | { kind: 'placed'; path: string }
  | { kind: 'unplaced' }
  | { kind: 'mismatch' }
  | { kind: 'unmeasured'; why: string };

function sha256Of(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    const s = createReadStream(file);
    s.on('error', reject);
    s.on('data', (b) => h.update(b));
    s.on('end', () => resolve(h.digest('hex')));
  });
}

// ─── The placement ──────────────────────────────────────────────────────────────────────────────────────────────────

/** The most a release body may hold (plan Point 7: the 1.5.0 build is about 120 MiB). */
export const TWG_PLACE_MAX_BYTES = 256 * 1024 * 1024;
/** The whole fetch's deadline. */
export const TWG_PLACE_DEADLINE_MS = 10 * 60 * 1000;
/** Redirects followed, each on the release address's own origin. */
const TWG_PLACE_MAX_REDIRECTS = 3;

export type TwgPlaceResult =
  | { kind: 'placed'; path: string }
  | { kind: 'refused'; word: 'twg-platform-unsupported' | 'twg-release-mismatch' | 'twg-unreadable'; why: string };

export interface TwgPlaceDeps {
  /** The fetch to use: the global one in production. */
  fetch?: typeof globalThis.fetch;
  /** The server's own platform and architecture, read at run time (A8 as amended by mail 68045). */
  platform?: string;
  arch?: string;
  maxBytes?: number;
  deadlineMs?: number;
}

/** The pin's platform word for this process, or null when the pinned release has no build for it. */
const platformWordOf = (platform: string, arch: string): string | null =>
  platform === 'linux' && arch === 'x64' ? 'linux-x64' : null;

/** Fetches the pinned release from `url`, checks its SHA-256 against the pin, and renames it into the slot at 0500. A redirect
 *  off the address's origin, a body past the cap, a status other than 200, the deadline and a network failure each refuse
 *  `twg-unreadable` with their own reason word; bytes that are not the pin's refuse `twg-release-mismatch`, and nothing is
 *  placed. The address must be https and name this platform's build of the pinned version. */
export async function placeTwgBinary(
  slot: string, pin: { version: string; sha256: string; platform: string }, url: string, deps: TwgPlaceDeps = {},
): Promise<TwgPlaceResult> {
  const word = platformWordOf(deps.platform ?? process.platform, deps.arch ?? process.arch);
  if (word === null || word !== pin.platform) return { kind: 'refused', word: 'twg-platform-unsupported', why: 'platform' };
  let origin: string;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.username !== '' || u.password !== '' || u.search !== '' || u.hash !== ''
      || !u.pathname.endsWith(`/twg-${pin.platform}-v${pin.version}`)) {
      return { kind: 'refused', word: 'twg-unreadable', why: 'address' };
    }
    origin = u.origin;
  } catch { return { kind: 'refused', word: 'twg-unreadable', why: 'address' }; }
  const slotOk = await ensureTwgSlot(slot);
  if (!slotOk.ok) return { kind: 'refused', word: 'twg-unreadable', why: `slot-${slotOk.why}` };

  const doFetch = deps.fetch ?? globalThis.fetch;
  const maxBytes = deps.maxBytes ?? TWG_PLACE_MAX_BYTES;
  const signal = AbortSignal.timeout(deps.deadlineMs ?? TWG_PLACE_DEADLINE_MS);
  const dir = path.dirname(twgBinaryPathOf(slot, pin.version));
  const dirWhy = await ensureDirectory(dir);
  if (dirWhy !== null) return { kind: 'refused', word: 'twg-unreadable', why: `slot-${dirWhy}` };
  const part = path.join(dir, `.twg.part-${process.pid}-${randomBytes(6).toString('hex')}`);
  try {
    let res: Response | null = null;
    let at = url;
    for (let hop = 0; hop <= TWG_PLACE_MAX_REDIRECTS; hop++) {
      const r = await doFetch(at, { redirect: 'manual', signal });
      if (r.status >= 300 && r.status < 400) {
        await r.body?.cancel();
        const loc = r.headers.get('location');
        let next: URL;
        try { next = new URL(loc ?? '', at); } catch { return { kind: 'refused', word: 'twg-unreadable', why: 'redirect' }; }
        if (loc === null || next.origin !== origin) return { kind: 'refused', word: 'twg-unreadable', why: 'redirect-off-origin' };
        at = next.href;
        continue;
      }
      res = r;
      break;
    }
    if (res === null) return { kind: 'refused', word: 'twg-unreadable', why: 'redirects' };
    if (res.status !== 200 || res.body === null) {
      await res.body?.cancel();
      return { kind: 'refused', word: 'twg-unreadable', why: `status-${res.status}` };
    }
    const declared = Number(res.headers.get('content-length') ?? '0');
    if (declared > maxBytes) { await res.body.cancel(); return { kind: 'refused', word: 'twg-unreadable', why: 'too-large' }; }
    const h = createHash('sha256');
    const fd = await open(part, 'wx', 0o600);
    let total = 0;
    try {
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        total += chunk.byteLength;
        if (total > maxBytes) return { kind: 'refused', word: 'twg-unreadable', why: 'too-large' };
        h.update(chunk);
        // The digest is of the bytes received, so what reached the file is counted: a short write is finished, a stuck one refused.
        for (let at = 0; at < chunk.byteLength;) {
          const { bytesWritten } = await fd.write(chunk.subarray(at));
          if (bytesWritten <= 0) return { kind: 'refused', word: 'twg-unreadable', why: 'short-write' };
          at += bytesWritten;
        }
      }
      await fd.sync();
    } finally { await fd.close(); }
    if (h.digest('hex') !== pin.sha256) return { kind: 'refused', word: 'twg-release-mismatch', why: 'sha256' };
    await chmod(part, 0o500);
    const target = twgBinaryPathOf(slot, pin.version);
    await rename(part, target);
    return { kind: 'placed', path: target };
  } catch (e) {
    const why = signal.aborted ? 'deadline' : `network-${errWord(e)}`;
    return { kind: 'refused', word: 'twg-unreadable', why };
  } finally {
    await rm(part, { force: true });
  }
}

/** Measures the binary the pin names: absent is `unplaced`; a link, a non-file, another user's file or one anyone but the owner
 *  can write is `unmeasured`; otherwise its bytes are hashed and equal to the pin is `placed`, else `mismatch`. */
export async function readTwgBinary(slot: string, pin: { version: string; sha256: string }): Promise<TwgBinaryState> {
  const file = twgBinaryPathOf(slot, pin.version);
  let st;
  try { st = await lstat(file); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { kind: 'unplaced' };
    return { kind: 'unmeasured', why: `unreadable-${errWord(e)}` };
  }
  if (st.isSymbolicLink()) return { kind: 'unmeasured', why: 'symlink' };
  if (!st.isFile()) return { kind: 'unmeasured', why: 'not-file' };
  if (st.uid !== process.getuid!()) return { kind: 'unmeasured', why: 'foreign-owner' };
  if ((st.mode & 0o022) !== 0) return { kind: 'unmeasured', why: 'writable' };
  let digest: string;
  try { digest = await sha256Of(file); } catch (e) { return { kind: 'unmeasured', why: `unreadable-${errWord(e)}` }; }
  return digest === pin.sha256 ? { kind: 'placed', path: file } : { kind: 'mismatch' };
}
