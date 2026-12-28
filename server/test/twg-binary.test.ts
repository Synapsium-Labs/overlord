// Kit wave 23, Task 4 (plan docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md, Point 2): the twg slot and the binary's check.
// Every case works in a fixture slot under the test's own temp directory and a fixture file for the binary; nothing runs.
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ensureTwgSlot, placeTwgBinary, readTwgBinary, twgBinaryPathOf, twgSlotOf } from '../src/kit/twgBinary.js';
import { mkTmp } from './tmpHelpers.js';

const SUBS = ['home', 'config', 'cache', 'tmp', 'bin'] as const;
const sha = (b: string): string => createHash('sha256').update(b).digest('hex');
const modeOf = (p: string): number => lstatSync(p).mode & 0o777;

afterEach(() => { vi.restoreAllMocks(); });

describe('the slot paths', () => {
  it('names the slot and the binary by their one form', () => {
    expect(twgSlotOf('/x/ccrc')).toBe('/x/ccrc/kit-twg');
    expect(twgBinaryPathOf('/x/ccrc/kit-twg', '1.5.0')).toBe('/x/ccrc/kit-twg/bin/1.5.0/twg');
  });
});

describe('ensureTwgSlot', () => {
  it('makes the slot and its five directories at 0700', async () => {
    const slot = twgSlotOf(mkTmp('twg-slot-'));
    expect(await ensureTwgSlot(slot)).toEqual({ ok: true });
    expect(modeOf(slot)).toBe(0o700);
    for (const s of SUBS) {
      expect(lstatSync(path.join(slot, s)).isDirectory(), s).toBe(true);
      expect(modeOf(path.join(slot, s)), s).toBe(0o700);
    }
  });

  it('accepts a slot it made before, and changes nothing', async () => {
    const slot = twgSlotOf(mkTmp('twg-slot-'));
    await ensureTwgSlot(slot);
    expect(await ensureTwgSlot(slot)).toEqual({ ok: true });
  });

  it('refuses a slot that is a symbolic link', async () => {
    const root = mkTmp('twg-slot-');
    const real = path.join(root, 'real');
    mkdirSync(real, { mode: 0o700 });
    const slot = path.join(root, 'kit-twg');
    symlinkSync(real, slot);
    expect(await ensureTwgSlot(slot)).toEqual({ ok: false, why: 'symlink' });
  });

  it('refuses a slot that is a file', async () => {
    const root = mkTmp('twg-slot-');
    const slot = path.join(root, 'kit-twg');
    writeFileSync(slot, 'x', { mode: 0o600 });
    expect(await ensureTwgSlot(slot)).toEqual({ ok: false, why: 'not-directory' });
  });

  it.each(SUBS)('refuses %s as a symbolic link', async (sub) => {
    const root = mkTmp('twg-slot-');
    const slot = twgSlotOf(root);
    mkdirSync(slot, { mode: 0o700 });
    const real = path.join(root, 'elsewhere');
    mkdirSync(real, { mode: 0o700 });
    symlinkSync(real, path.join(slot, sub));
    expect(await ensureTwgSlot(slot)).toEqual({ ok: false, why: 'symlink' });
  });

  it.each(SUBS)('refuses %s as a file', async (sub) => {
    const slot = twgSlotOf(mkTmp('twg-slot-'));
    mkdirSync(slot, { mode: 0o700 });
    writeFileSync(path.join(slot, sub), 'x', { mode: 0o600 });
    expect(await ensureTwgSlot(slot)).toEqual({ ok: false, why: 'not-directory' });
  });

  it('refuses a slot with a group or other bit, and leaves its mode alone', async () => {
    const slot = twgSlotOf(mkTmp('twg-slot-'));
    mkdirSync(slot, { mode: 0o700 });
    chmodSync(slot, 0o750);
    expect(await ensureTwgSlot(slot)).toEqual({ ok: false, why: 'loose-mode' });
    expect(modeOf(slot)).toBe(0o750);
  });

  it.each(SUBS)('refuses %s with another permission bit, and leaves its mode alone', async (sub) => {
    const slot = twgSlotOf(mkTmp('twg-slot-'));
    expect(await ensureTwgSlot(slot)).toEqual({ ok: true });
    const d = path.join(slot, sub);
    chmodSync(d, 0o705);
    expect(await ensureTwgSlot(slot)).toEqual({ ok: false, why: 'loose-mode' });
    expect(modeOf(d)).toBe(0o705);
  });

  it('refuses a directory another user owns', async () => {
    const slot = twgSlotOf(mkTmp('twg-slot-'));
    mkdirSync(slot, { mode: 0o700 });
    const uid = process.getuid!();
    vi.spyOn(process, 'getuid').mockReturnValue(uid + 1);
    expect(await ensureTwgSlot(slot)).toEqual({ ok: false, why: 'foreign-owner' });
  });

  it('does not make the other directories when it refuses the slot', async () => {
    const slot = twgSlotOf(mkTmp('twg-slot-'));
    mkdirSync(slot, { mode: 0o700 });
    chmodSync(slot, 0o770);
    await ensureTwgSlot(slot);
    expect(existsSync(path.join(slot, 'home'))).toBe(false);
  });
});

describe('readTwgBinary', () => {
  const BYTES = '#!/bin/sh\nexit 0\n';
  const pinFor = (bytes: string): { version: string; sha256: string } => ({ version: '9.9.9', sha256: sha(bytes) });
  async function slotWith(bytes: string | null, mode = 0o700): Promise<{ slot: string; bin: string }> {
    const slot = twgSlotOf(mkTmp('twg-bin-'));
    expect(await ensureTwgSlot(slot)).toEqual({ ok: true });
    const bin = twgBinaryPathOf(slot, '9.9.9');
    if (bytes !== null) {
      mkdirSync(path.dirname(bin), { recursive: true, mode: 0o700 });
      writeFileSync(bin, bytes, { mode });
      chmodSync(bin, mode);
    }
    return { slot, bin };
  }

  it('answers placed with the path when the bytes match the pin', async () => {
    const { slot, bin } = await slotWith(BYTES);
    expect(await readTwgBinary(slot, pinFor(BYTES))).toEqual({ kind: 'placed', path: bin });
  });

  it('answers unplaced when the binary is absent', async () => {
    const { slot } = await slotWith(null);
    expect(await readTwgBinary(slot, pinFor(BYTES))).toEqual({ kind: 'unplaced' });
  });

  it('answers mismatch when the bytes differ from the pin', async () => {
    const { slot } = await slotWith(BYTES + '#');
    expect(await readTwgBinary(slot, pinFor(BYTES))).toEqual({ kind: 'mismatch' });
  });

  it('answers unmeasured for a symbolic link, even to the right bytes', async () => {
    const { slot, bin } = await slotWith(null);
    const real = path.join(slot, 'real-twg');
    writeFileSync(real, BYTES, { mode: 0o700 });
    mkdirSync(path.dirname(bin), { recursive: true, mode: 0o700 });
    symlinkSync(real, bin);
    const r = await readTwgBinary(slot, pinFor(BYTES));
    // The reason word too: a link is refused as a link, not only by the not-a-file check behind it (mutant X5).
    expect(r).toEqual({ kind: 'unmeasured', why: 'symlink' });
  });

  it('answers unmeasured for a directory', async () => {
    const { slot, bin } = await slotWith(null);
    mkdirSync(bin, { recursive: true, mode: 0o700 });
    const r = await readTwgBinary(slot, pinFor(BYTES));
    expect(r.kind).toBe('unmeasured');
  });

  it.each([0o720, 0o702, 0o770, 0o707])('answers unmeasured for a group or other write bit (%o)', async (mode) => {
    const { slot } = await slotWith(BYTES, mode);
    const r = await readTwgBinary(slot, pinFor(BYTES));
    expect(r.kind).toBe('unmeasured');
  });

  it('answers unmeasured for a file another user owns', async () => {
    const { slot } = await slotWith(BYTES);
    const uid = process.getuid!();
    vi.spyOn(process, 'getuid').mockReturnValue(uid + 1);
    const r = await readTwgBinary(slot, pinFor(BYTES));
    expect(r.kind).toBe('unmeasured');
  });

  it('answers unmeasured, not unplaced, for a file it cannot read', async () => {
    if (process.getuid!() === 0) return;
    const { slot } = await slotWith(BYTES, 0o300);
    const r = await readTwgBinary(slot, pinFor(BYTES));
    expect(r.kind).toBe('unmeasured');
    if (r.kind === 'unmeasured') expect(r.why).not.toBe('');
  });

  it('answers unmeasured, not unplaced, when a directory above is not searchable', async () => {
    if (process.getuid!() === 0) return;
    const { slot } = await slotWith(BYTES);
    const dir = path.join(slot, 'bin', '9.9.9');
    chmodSync(dir, 0o600);
    try {
      const r = await readTwgBinary(slot, pinFor(BYTES));
      expect(r.kind).toBe('unmeasured');
    } finally { chmodSync(dir, 0o700); }
  });
});

// Task 5: the placement, against a fake release (no network): a fetch that answers from a table of addresses.
describe('placeTwgBinary', () => {
  const BODY = 'fixture twg build\n';
  const PIN = { version: '1.5.0', sha256: sha(BODY), platform: 'linux-x64' };
  const URL_OK = 'https://release.example/cli/twg-linux-x64-v1.5.0';
  const LINUX = { platform: 'linux', arch: 'x64' };
  type Answer = { status: number; body?: string; location?: string; length?: string };
  const fakeFetch = (table: Record<string, Answer>, asked: string[] = []): typeof globalThis.fetch =>
    (async (input: string | URL | Request, init?: RequestInit) => {
      const at = String(input);
      asked.push(at);
      expect(init?.redirect).toBe('manual');
      const a = table[at];
      if (a === undefined) throw Object.assign(new Error('refused'), { code: 'ECONNREFUSED' });
      const headers = new Headers();
      if (a.location !== undefined) headers.set('location', a.location);
      if (a.length !== undefined) headers.set('content-length', a.length);
      return new Response(a.body ?? null, { status: a.status, headers });
    }) as typeof globalThis.fetch;
  const slotIn = (): string => twgSlotOf(mkTmp('twg-place-'));
  const leftovers = (slot: string): string[] => readdirSync(path.join(slot, 'bin', '1.5.0')).filter((n) => n.startsWith('.'));

  it('places the pinned bytes at 0500, where readTwgBinary then measures them placed', async () => {
    const slot = slotIn();
    const res = await placeTwgBinary(slot, PIN, URL_OK, { ...LINUX, fetch: fakeFetch({ [URL_OK]: { status: 200, body: BODY } }) });
    expect(res).toEqual({ kind: 'placed', path: twgBinaryPathOf(slot, '1.5.0') });
    expect(modeOf(twgBinaryPathOf(slot, '1.5.0'))).toBe(0o500);
    expect(await readTwgBinary(slot, PIN)).toEqual({ kind: 'placed', path: twgBinaryPathOf(slot, '1.5.0') });
    expect(leftovers(slot)).toEqual([]);
  });

  // Review 6539 m3: the digest is of the bytes received, so only the count `write` returns says they reached the file.
  it('finishes a short write, and refuses one that makes no progress, placing nothing', async () => {
    const probe = await open(path.join(mkTmp('twg-place-'), 'probe'), 'w');
    const proto = Object.getPrototypeOf(probe) as { write(...a: unknown[]): Promise<{ bytesWritten: number }> };
    await probe.close();
    const real = proto.write;
    const answer = { ...LINUX, fetch: fakeFetch({ [URL_OK]: { status: 200, body: BODY } }) };
    vi.spyOn(proto, 'write').mockImplementationOnce(function (this: unknown, b: unknown) {
      return real.call(this, (b as Uint8Array).subarray(0, 5));
    });
    const slot = slotIn();
    expect(await placeTwgBinary(slot, PIN, URL_OK, answer)).toMatchObject({ kind: 'placed' });
    expect(readFileSync(twgBinaryPathOf(slot, '1.5.0'), 'utf8')).toBe(BODY);
    vi.spyOn(proto, 'write').mockResolvedValue({ bytesWritten: 0 });
    const stuck = slotIn();
    expect(await placeTwgBinary(stuck, PIN, URL_OK, answer)).toEqual({ kind: 'refused', word: 'twg-unreadable', why: 'short-write' });
    expect(existsSync(twgBinaryPathOf(stuck, '1.5.0'))).toBe(false);
    expect(leftovers(stuck)).toEqual([]);
  });

  it('follows a redirect on the same origin, and refuses one off it without fetching there', async () => {
    const slot = slotIn();
    const same = 'https://release.example/cdn/twg-linux-x64-v1.5.0';
    expect(await placeTwgBinary(slot, PIN, URL_OK, { ...LINUX, fetch: fakeFetch({
      [URL_OK]: { status: 302, location: '/cdn/twg-linux-x64-v1.5.0' }, [same]: { status: 200, body: BODY } }) })).toMatchObject({ kind: 'placed' });
    const asked: string[] = [];
    const off = await placeTwgBinary(slotIn(), PIN, URL_OK, { ...LINUX, fetch: fakeFetch({
      [URL_OK]: { status: 302, location: 'https://elsewhere.example/twg-linux-x64-v1.5.0' } }, asked) });
    expect(off).toEqual({ kind: 'refused', word: 'twg-unreadable', why: 'redirect-off-origin' });
    expect(asked).toEqual([URL_OK]);
  });

  it('refuses bytes that are not the pin, and places nothing', async () => {
    const slot = slotIn();
    const res = await placeTwgBinary(slot, PIN, URL_OK, { ...LINUX, fetch: fakeFetch({ [URL_OK]: { status: 200, body: 'other bytes' } }) });
    expect(res).toEqual({ kind: 'refused', word: 'twg-release-mismatch', why: 'sha256' });
    expect(existsSync(twgBinaryPathOf(slot, '1.5.0'))).toBe(false);
    expect(leftovers(slot)).toEqual([]);
  });

  it('refuses a body past the cap, declared or streamed, and leaves no part file', async () => {
    const slot = slotIn();
    expect(await placeTwgBinary(slot, PIN, URL_OK, { ...LINUX, maxBytes: 4,
      fetch: fakeFetch({ [URL_OK]: { status: 200, body: BODY, length: String(BODY.length) } }) }))
      .toEqual({ kind: 'refused', word: 'twg-unreadable', why: 'too-large' });
    expect(await placeTwgBinary(slot, PIN, URL_OK, { ...LINUX, maxBytes: 4, fetch: fakeFetch({ [URL_OK]: { status: 200, body: BODY } }) }))
      .toEqual({ kind: 'refused', word: 'twg-unreadable', why: 'too-large' });
    expect(existsSync(twgBinaryPathOf(slot, '1.5.0'))).toBe(false);
    expect(leftovers(slot)).toEqual([]);
  });

  it('keeps a status, a network failure and the deadline apart', async () => {
    expect(await placeTwgBinary(slotIn(), PIN, URL_OK, { ...LINUX, fetch: fakeFetch({ [URL_OK]: { status: 404, body: 'no' } }) }))
      .toEqual({ kind: 'refused', word: 'twg-unreadable', why: 'status-404' });
    expect(await placeTwgBinary(slotIn(), PIN, URL_OK, { ...LINUX, fetch: fakeFetch({}) }))
      .toEqual({ kind: 'refused', word: 'twg-unreadable', why: 'network-econnrefused' });
    const hang = (async (_i: unknown, init?: RequestInit) => new Promise<Response>((_r, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
    })) as typeof globalThis.fetch;
    expect(await placeTwgBinary(slotIn(), PIN, URL_OK, { ...LINUX, fetch: hang, deadlineMs: 50 }))
      .toEqual({ kind: 'refused', word: 'twg-unreadable', why: 'deadline' });
  });

  it('refuses another platform before any fetch, and an address that is not https or not this build', async () => {
    const asked: string[] = [];
    for (const other of [{ platform: 'darwin', arch: 'arm64' }, { platform: 'linux', arch: 'arm64' }]) {
      expect(await placeTwgBinary(slotIn(), PIN, URL_OK, { ...other, fetch: fakeFetch({}, asked) }))
        .toEqual({ kind: 'refused', word: 'twg-platform-unsupported', why: 'platform' });
    }
    for (const bad of ['http://release.example/cli/twg-linux-x64-v1.5.0', 'https://release.example/cli/twg-linux-x64-v1.4.0',
      'https://release.example/cli/twg-linux-x64-v1.5.0?x=1', 'https://user@release.example/cli/twg-linux-x64-v1.5.0', 'not an address']) {
      expect(await placeTwgBinary(slotIn(), PIN, bad, { ...LINUX, fetch: fakeFetch({}, asked) }), bad)
        .toEqual({ kind: 'refused', word: 'twg-unreadable', why: 'address' });
    }
    expect(asked).toEqual([]);
  });

  it('refuses an unsafe slot without fetching', async () => {
    const root = mkTmp('twg-place-');
    const slot = twgSlotOf(root);
    mkdirSync(slot, { mode: 0o755 });
    chmodSync(slot, 0o755);
    const asked: string[] = [];
    expect(await placeTwgBinary(slot, PIN, URL_OK, { ...LINUX, fetch: fakeFetch({}, asked) }))
      .toEqual({ kind: 'refused', word: 'twg-unreadable', why: 'slot-loose-mode' });
    expect(asked).toEqual([]);
  });
});
