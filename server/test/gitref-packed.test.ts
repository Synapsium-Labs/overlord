// `readBranchTip`'s packed arm (#5695): a branch that lives only in the packed refs file is looked up with bounded
// reads, never by carrying the whole file over the link. The loose arm's own cases are `coord-fingerprint.test.ts`'s.
import { describe, it, expect } from 'vitest';
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { localIO, type FleetIO } from '../src/io.js';
import { readBranchTip } from '../src/coord/gitref.js';
import { PACKED_WHOLE_READ_MAX_BYTES, PACKED_WINDOW_BYTES } from '../src/coord/packedRefs.js';
import { mkTmp } from './tmpHelpers.js';

const BRANCH = 'ws/quiet-mesa';
const TIP = 'a'.repeat(40);
const NEW_TIP = 'b'.repeat(40);

/** A sorted packed refs file of many windows, with `ws/quiet-mesa` at `tip` in its place among the other branches. */
function packedText(tip: string, others = 1500): string {
  const names: Array<[string, string]> = Array.from({ length: others }, (_, i): [string, string] =>
    [`refs/heads/ws/n${String(i).padStart(5, '0')}-${'p'.repeat(60)}`, i.toString(16).padStart(40, '0')]);
  names.push([`refs/heads/${BRANCH}`, tip]);
  names.sort((a, b) => Buffer.compare(Buffer.from(a[0]), Buffer.from(b[0])));
  return `# pack-refs with: peeled fully-peeled sorted \n${names.map(([n, s]) => `${s} ${n}`).join('\n')}\n`;
}

function repo(text: string | null): { root: string; packed: string } {
  const root = mkTmp('ccrc-git-packed-');
  const git = path.join(root, 'demo', '.git');
  mkdirSync(path.join(git, 'refs', 'heads'), { recursive: true });
  const packed = path.join(git, 'packed-refs');
  if (text !== null) writeFileSync(packed, text);
  return { root, packed };
}

/** `localIO`, counting what reaches the packed file. */
function counting(packed: string, over: Partial<FleetIO> = {}): { io: FleetIO; seen: { whole: number; ranges: number; most: number } } {
  const seen = { whole: 0, ranges: 0, most: 0 };
  const base: FleetIO = { ...localIO, ...over };
  const io: FleetIO = {
    ...base,
    readFile: async (p) => { if (p === packed) seen.whole += 1; return base.readFile(p); },
    readFileFromBytesMeasured: async (p, o, m, t, s) => {
      if (p === packed) { seen.ranges += 1; seen.most = Math.max(seen.most, m); }
      return base.readFileFromBytesMeasured(p, o, m, t, s);
    },
  };
  return { io, seen };
}

const tipOf = (io: FleetIO, root: string): Promise<string | null> => readBranchTip(io, root, 'demo', BRANCH);

describe('readBranchTip: a branch that exists only in the packed file', () => {
  it('is found by bounded reads, with no read of the whole file', async () => {
    const { root, packed } = repo(packedText(TIP));
    const { io, seen } = counting(packed);
    expect(await tipOf(io, root)).toBe(TIP);
    expect(seen.whole).toBe(0);
    expect(seen.ranges).toBeGreaterThan(1);
    expect(seen.most).toBeLessThanOrEqual(PACKED_WINDOW_BYTES + 4098);
  });

  it('is found when the link cannot carry the whole file at all', async () => {
    const { root, packed } = repo(packedText(TIP));
    const { io } = counting(packed, { readFile: async (p) => (p === packed ? null : localIO.readFile(p)) });
    expect(await tipOf(io, root)).toBe(TIP);
  });

  it('is null, with no whole read, when there is no packed file', async () => {
    const { root, packed } = repo(null);
    const { io, seen } = counting(packed);
    expect(await tipOf(io, root)).toBeNull();
    expect(seen.whole).toBe(0);
  });

  it('is null, with no whole read, when a read in the middle of the search fails', async () => {
    const { root, packed } = repo(packedText(TIP));
    let n = 0;
    const { io, seen } = counting(packed, {
      readFileFromBytesMeasured: async (p, o, m) => (p === packed && (n += 1) > 1
        ? { ok: false, reason: 'unreadable' } : localIO.readFileFromBytesMeasured(p, o, m)),
    });
    expect(await tipOf(io, root)).toBeNull();
    expect(seen.whole).toBe(0);
  });

  it('is null, with no whole read, when the first read after a restart fails', async () => {
    const { root, packed } = repo(packedText(TIP));
    let n = 0;
    const { io, seen } = counting(packed, {
      readFileFromBytesMeasured: async (p, o, m) => {
        const r = await localIO.readFileFromBytesMeasured(p, o, m);
        if (p !== packed) return r;
        n += 1;
        // The second read names another size, so the search starts again; its first read is the one that fails.
        if (n === 2 && r.ok) return { ok: true, bytes: r.bytes, size: r.size + 1 };
        return n === 3 ? { ok: false, reason: 'unreadable' } : r;
      },
    });
    expect(await tipOf(io, root)).toBeNull();
    expect(n).toBe(3);
    expect(seen.whole).toBe(0);
  });

  it('answers from the new file when the old one is replaced by a rename in the middle of the search', async () => {
    const { root, packed } = repo(packedText(TIP));
    let n = 0;
    const { io } = counting(packed, {
      readFileFromBytesMeasured: async (p, o, m) => {
        const r = await localIO.readFileFromBytesMeasured(p, o, m);
        if (p === packed && (n += 1) === 1) {
          writeFileSync(`${packed}.new`, packedText(NEW_TIP, 1600));
          renameSync(`${packed}.new`, packed);
        }
        return r;
      },
    });
    expect(await tipOf(io, root)).toBe(NEW_TIP);
  });
});

describe('readBranchTip: an agent that cannot answer a byte read', () => {
  /** The older agent: every byte read is `unreadable`; the whole read works as it always has. */
  const older: Partial<FleetIO> = { readFileFromBytesMeasured: async () => ({ ok: false, reason: 'unreadable' }) };

  it('answers what it answered before, from the whole read', async () => {
    const { root, packed } = repo(packedText(TIP));
    const { io, seen } = counting(packed, older);
    expect(await tipOf(io, root)).toBe(TIP);
    expect(seen.whole).toBe(1);
  });

  it('is null without a whole read when the file is larger than the link can carry', async () => {
    const { root, packed } = repo(packedText(TIP));
    const { io, seen } = counting(packed, {
      ...older,
      statMeasured: async (p) => (p === packed ? { ok: true, mtimeMs: 1, size: PACKED_WHOLE_READ_MAX_BYTES + 1 } : localIO.statMeasured(p)),
    });
    expect(await tipOf(io, root)).toBeNull();
    expect(seen.whole).toBe(0);
  });

  it('reads the whole file at exactly the largest size it may', async () => {
    const { root, packed } = repo(packedText(TIP));
    const { io } = counting(packed, {
      ...older,
      statMeasured: async (p) => (p === packed ? { ok: true, mtimeMs: 1, size: PACKED_WHOLE_READ_MAX_BYTES } : localIO.statMeasured(p)),
    });
    expect(await tipOf(io, root)).toBe(TIP);
  });

  it('is null without a whole read when the size cannot be measured', async () => {
    const { root, packed } = repo(packedText(TIP));
    const { io, seen } = counting(packed, {
      ...older,
      statMeasured: async (p) => (p === packed ? { ok: false, reason: 'unreadable' } : localIO.statMeasured(p)),
    });
    expect(await tipOf(io, root)).toBeNull();
    expect(seen.whole).toBe(0);
  });
});
