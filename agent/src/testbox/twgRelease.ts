// Context C12 Kit, L3 (Kit wave 23 PR B, slice 3; spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 3.2). The
// test box's check of the Atlassian CLI's pinned release, before anything of it runs. The files come from the release's own origin and
// from the npm registry; every address is this release's own (`shared/twgManifest.ts`), never one a console or a fetched file named.
//
// The steps, in the spec's order, and each refuses `twg-release-mismatch` with a detail that names it:
//   1. the binary's SHA-256 is the pinned one;
//   2. the checksums file lists that SHA-256 for this platform's file;
//   3. the distribution file is the pinned one (D-10076), and its integrity for the registry's package is the tarball's own SHA-512;
//      the registry states the same;
//   4. both of the registry's signatures over the name, version and that integrity verify against the pinned key;
//   5. `bin/twg` inside the tarball, taken out without npm, is the binary of step 1.
// A file that could not be read at all is `fetch-failed`: it says nothing about the release.
import { createHash, createPublicKey, verify } from 'node:crypto';
import { createReadStream, lstatSync, mkdirSync } from 'node:fs';
import { open } from 'node:fs/promises';
import path from 'node:path';
import { errWord, fetchOnOrigin } from '../../../shared/originFetch.js';
import type { TwgRelease } from '../../../shared/twgManifest.js';
import type { Exec } from './exec.js';
import { Refuse, sayable } from './kitRefuse.js';

/** The npm registry's copy of the release and the registry's public signing key (`shared/twgManifest.ts#TWG_REGISTRY`). */
export interface TwgRegistry {
  readonly package: string;
  readonly version: string;
  readonly key: { readonly id: string; readonly type: string; readonly spki: string };
}

export interface TwgReleaseDeps {
  readonly release: TwgRelease;
  readonly registry: TwgRegistry;
  /** The registry's base address (default npm's own): the box's upstream, which is the one its firewall opens. The signatures are
   *  checked against the pinned key whichever answered. */
  readonly registryBase?: string;
  readonly fetch: typeof globalThis.fetch;
}

export const TWG_REGISTRY_BASE = 'https://registry.npmjs.org';
/** The most the binary or the tarball may hold (the 1.5.0 build is about 120 MiB). */
export const TWG_LARGE_MAX_BYTES = 256 * 1024 * 1024;
/** The most a text file of the release may hold. CHOSEN, not measured. */
export const TWG_SMALL_MAX_BYTES = 1024 * 1024;

const mismatch = (detail: string): Refuse => new Refuse('twg-release-mismatch', detail);

/** The body of one file, chunk by chunk, within `max` bytes. */
async function read(d: TwgReleaseDeps, signal: AbortSignal, what: string, url: string, max: number, take: (chunk: Uint8Array) => Promise<void> | void): Promise<void> {
  const unread = (why: string): Refuse => new Refuse('fetch-failed', `${what} could not be read: ${why}`);
  try {
    const got = await fetchOnOrigin(url, d.fetch, signal);
    if (!got.ok) throw unread(got.why);
    let total = 0;
    for await (const chunk of got.body as unknown as AsyncIterable<Uint8Array>) {
      total += chunk.byteLength;
      if (total > max) throw unread('it is over its size limit');
      await take(chunk);
    }
  } catch (e) {
    throw e instanceof Refuse ? e : unread(signal.aborted ? 'the fetch passed its time bound' : errWord(e));
  }
}

async function small(d: TwgReleaseDeps, signal: AbortSignal, what: string, url: string): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  await read(d, signal, what, url, TWG_SMALL_MAX_BYTES, (c) => { chunks.push(c); });
  return Buffer.concat(chunks);
}

/** One large file to disk, answering its digest. */
async function save(d: TwgReleaseDeps, signal: AbortSignal, what: string, url: string, file: string, algorithm: 'sha256' | 'sha512'): Promise<Buffer> {
  const h = createHash(algorithm);
  const out = await open(file, 'wx', 0o600);
  try {
    await read(d, signal, what, url, TWG_LARGE_MAX_BYTES, async (c) => { h.update(c); await out.writeFile(c); });
  } finally { await out.close(); }
  return h.digest();
}

export function sha256OfFile(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', (b) => h.update(b)).on('error', reject).on('end', () => resolve(h.digest('hex')));
  });
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
function json(b: Buffer): unknown {
  try { return JSON.parse(b.toString('utf8')) as unknown; } catch { return null; }
}

/** Whether a checksums file lists `sha256` for this platform's build: at least one line names the build, with or without its version,
 *  and every line that does carries that hash. A line for another platform says nothing. */
export function checksumsList(text: string, r: Pick<TwgRelease, 'platform' | 'version' | 'sha256'>): boolean {
  const names = [`twg-${r.platform}`, `twg-${r.platform}-v${r.version}`];
  const ours = text.split('\n').flatMap((l) => {
    const m = /^([0-9a-f]{64})\s+\*?(\S+)\s*$/i.exec(l);
    return m !== null && names.includes(m[2]!) ? [m[1]!.toLowerCase()] : [];
  });
  return ours.length > 0 && ours.every((h) => h === r.sha256);
}

/** The integrity a distribution file states for one package, or null when it states none. */
export function distributedIntegrity(file: unknown, pkg: string, version: string): string | null {
  if (!isObj(file) || !Array.isArray(file['packages'])) return null;
  const ours = file['packages'].filter((p): p is Record<string, unknown> => isObj(p) && p['name'] === pkg && p['version'] === version);
  const tarball = ours.length === 1 ? ours[0]!['tarball'] : null;
  return isObj(tarball) && typeof tarball['integrity'] === 'string' ? tarball['integrity'] : null;
}

/** Whether a version's registry entry carries at least two signatures, each naming the pinned key and each verifying over the name, the
 *  version and `integrity`. A signature by another key refuses, even beside two good ones: the pin is then out of date. */
export function registrySigned(signatures: unknown, reg: TwgRegistry, integrity: string): boolean {
  if (!Array.isArray(signatures) || signatures.length < 2) return false;
  const key = createPublicKey({ key: Buffer.from(reg.key.spki, 'base64'), type: 'spki', format: 'der' });
  const signed = Buffer.from(`${reg.package}@${reg.version}:${integrity}`);
  return signatures.every((s) => {
    if (!isObj(s) || s['keyid'] !== reg.key.id || typeof s['sig'] !== 'string') return false;
    try { return verify('sha256', signed, key, Buffer.from(s['sig'], 'base64')); } catch { return false; }
  });
}

/** Fetch the release into `dir` (made here, the caller's to remove), check it, and answer the checked binary's path in it. */
export async function checkTwgRelease(d: TwgReleaseDeps, tar: Exec, dir: string, signal: AbortSignal): Promise<string> {
  const { release: r, registry: reg } = d;
  mkdirSync(dir, { mode: 0o700 });
  const binary = path.join(dir, 'twg');
  if ((await save(d, signal, 'the binary', r.addresses.binary, binary, 'sha256')).toString('hex') !== r.sha256) {
    throw mismatch('the binary at the release\'s address is not the pinned one (its SHA-256 differs)');
  }
  if (!checksumsList((await small(d, signal, 'the checksums file', r.addresses.checksums)).toString('utf8'), r)) {
    throw mismatch(`the checksums file does not list the pinned SHA-256 for ${r.platform}`);
  }
  const distribution = await small(d, signal, 'the distribution file', r.addresses.distribution);
  if (createHash('sha256').update(distribution).digest('hex') !== r.distributionSha256) throw mismatch('the distribution file is not the pinned one (its SHA-256 differs)');

  const base = (d.registryBase ?? TWG_REGISTRY_BASE).replace(/\/+$/, '');
  const encoded = reg.package.replace('/', '%2F');
  const entry = json(await small(d, signal, 'the npm registry\'s entry for the release', `${base}/${encoded}/${reg.version}`));
  const dist = isObj(entry) && isObj(entry['dist']) ? entry['dist'] : {};
  const tgz = path.join(dir, 'package.tgz');
  // The tarball's address is worked out, never read from the entry.
  const tarball = `${base}/${encoded}/-/${reg.package.slice(reg.package.indexOf('/') + 1)}-${reg.version}.tgz`;
  const integrity = `sha512-${(await save(d, signal, 'the npm registry\'s tarball', tarball, tgz, 'sha512')).toString('base64')}`;
  if (distributedIntegrity(json(distribution), reg.package, reg.version) !== integrity) {
    throw mismatch('the distribution file states another integrity than the tarball has');
  }
  if (dist['integrity'] !== integrity) throw mismatch('the npm registry states another integrity than its own tarball has');
  if (!registrySigned(dist['signatures'], reg, integrity)) throw mismatch('the signatures the npm registry lists do not both verify against the pinned key');

  const inside = path.join(dir, 'package', 'bin', 'twg');
  const out = await tar('tar', ['-xzf', tgz, '-C', dir, 'package/bin/twg']);
  if (out.killed) throw new Refuse('fetch-failed', 'the tarball could not be unpacked within its time bound');
  if (out.status !== 0) throw mismatch(`the tarball holds no bin/twg that could be read: ${sayable(out.stderr).slice(-200)}`);
  if (!lstatSync(inside).isFile() || await sha256OfFile(inside) !== r.sha256) throw mismatch('the bin/twg inside the tarball is not the checked binary');
  return binary;
}
