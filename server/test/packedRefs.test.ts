// The bounded lookup of one ref in git's packed refs file (#5695): the pure search, over bytes held in memory.
// The oracle for "same answer as before" is a verbatim copy of the whole-file loop `readBranchTip` used to run, kept
// here so it cannot drift with the code under test.
import { describe, it, expect } from 'vitest';
import {
  lookupPackedRef, lookupPackedText, PACKED_CHUNK_BYTES, PACKED_LINE_MAX_BYTES, PACKED_MAX_BYTES, PACKED_MAX_READS,
  PACKED_UNSORTED_MAX_BYTES, PACKED_WINDOW_BYTES,
  type PackedLimits, type PackedLookup, type PackedRead, type PackedReader,
} from '../src/coord/packedRefs.js';

/** The old loop, byte for byte in its decisions. */
function oldScan(packed: string, branch: string): string | null {
  for (const line of packed.split('\n')) {
    if (line.startsWith('#') || line.startsWith('^')) continue;
    if (line.length < 42 || line[40] !== ' ') continue;
    if (line.slice(41).trim() !== `refs/heads/${branch}`) continue;
    const sha = line.slice(0, 40);
    if (/^[0-9a-f]{40}$/.test(sha)) return sha;
  }
  return null;
}

const HEADER = '# pack-refs with: peeled fully-peeled sorted \n';

/** A deterministic generator: a failing seed reproduces. */
function prng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 2 ** 32; };
}

const shaOf = (r: () => number): string => Array.from({ length: 40 }, () => '0123456789abcdef'[Math.floor(r() * 16)]).join('');

interface Ref { name: string; sha: string; peeled?: string }

/** git orders the file by the bytes of the ref name (`strcmp`), never by locale. */
const byteOrder = (a: Ref, b: Ref): number => Buffer.compare(Buffer.from(a.name), Buffer.from(b.name));

function render(refs: readonly Ref[], opts: { header?: string; finalNewline?: boolean } = {}): string {
  const body = refs.map((x) => `${x.sha} ${x.name}${x.peeled === undefined ? '' : `\n^${x.peeled}`}`).join('\n');
  const text = (opts.header ?? HEADER) + body;
  return body !== '' && (opts.finalNewline ?? true) ? `${text}\n` : text;
}

interface Calls { reads: number; bytes: number }

/** A reader over `content()`, with the file's size and an identity that names the content's generation. */
function readerOf(content: () => Buffer, ident: () => string | undefined = () => 'g1', calls: Calls = { reads: 0, bytes: 0 }): PackedReader {
  return async (offset, maxBytes): Promise<PackedRead> => {
    calls.reads += 1;
    calls.bytes += maxBytes;
    const buf = content();
    if (offset > buf.length) return { ok: false, reason: 'unreadable' };
    const bytes = new Uint8Array(buf.subarray(offset, Math.min(buf.length, offset + maxBytes)));
    const id = ident();
    return bytes.length > 0 && id !== undefined ? { ok: true, bytes, size: buf.length, ident: id } : { ok: true, bytes, size: buf.length };
  };
}

const look = (text: string | Buffer, branch: string, limits?: Partial<PackedLimits>, calls?: Calls): Promise<PackedLookup> => {
  const buf = Buffer.from(text);
  return lookupPackedRef(readerOf(() => buf, undefined, calls), `refs/heads/${branch}`, limits);
};

/** What the old loop's answer means in the new vocabulary, for a well-formed file. */
const asLookup = (sha: string | null): PackedLookup => (sha === null ? { kind: 'absent' } : { kind: 'found', sha });

/** Small windows, so a file of a few hundred bytes is searched by halves over many probes. */
const TINY: Partial<PackedLimits> = { window: 400, line: 96, chunk: 128 };

const STEMS = ['a', 'ab', 'ab-c', 'ab.c', 'ab/c', 'Ab', 'Z', 'zz', '_x', 'm1', 'm10', 'm2', 'quiet', 'quiet-mesa'];
const SPACES = ['refs/heads/', 'refs/heads/ws/', 'refs/remotes/origin/ws/', 'refs/tags/ws/', 'refs/attic/', 'refs/ws-attic/'];

/** A well-formed file as git writes it, plus the branch names worth asking about. */
function generate(seed: number): { refs: Ref[]; branches: string[] } {
  const r = prng(seed);
  const count = Math.floor(r() * 60);
  const names = new Set<string>();
  for (let i = 0; i < count; i += 1) {
    const space = SPACES[Math.floor(r() * SPACES.length)]!;
    const stem = STEMS[Math.floor(r() * STEMS.length)]!;
    names.add(`${space}${stem}${r() < 0.5 ? '' : `-${Math.floor(r() * 40)}`}`);
  }
  const refs = [...names].map((name): Ref => ({
    name, sha: shaOf(r), ...(name.startsWith('refs/tags/') && r() < 0.6 ? { peeled: shaOf(r) } : {}),
  }));
  if (r() < 0.3) refs.push({ name: 'refs/tags/é-release', sha: shaOf(r), peeled: shaOf(r) });
  refs.sort(byteOrder);
  // Every branch in the file, the name of every other ref's tail (a tag of the same name is not the branch), prefixes,
  // extensions and names before the first and after the last.
  const branches = new Set<string>(['A', 'zzzz', 'ws', 'ws/a', 'ws/quiet', 'ws/quiet-mesa', 'absent/branch']);
  for (const x of refs) {
    const tail = x.name.replace(/^refs\/(heads|tags|remotes\/origin|attic|ws-attic)\//, '');
    if (!/^[A-Za-z0-9][A-Za-z0-9._\-/]*$/.test(tail)) continue;
    branches.add(tail);
    branches.add(tail.slice(0, -1) || 'q');
    branches.add(`${tail}0`);
  }
  return { refs, branches: [...branches] };
}

describe('lookupPackedRef: the same answer as the whole-file loop', () => {
  it('over generated sorted files, searched by halves with small windows', async () => {
    for (let seed = 1; seed <= 250; seed += 1) {
      const { refs, branches } = generate(seed);
      const text = render(refs, { finalNewline: seed % 3 !== 0 });
      for (const branch of branches) {
        expect(await look(text, branch, TINY), `seed ${seed} branch ${branch}`).toEqual(asLookup(oldScan(text, branch)));
      }
    }
  });

  it('over generated files with no sorted trait, in any order, scanned in pieces', async () => {
    for (let seed = 1; seed <= 120; seed += 1) {
      const { refs, branches } = generate(seed);
      const r = prng(seed * 7);
      const shuffled = [...refs].sort(() => r() - 0.5);
      const header = seed % 2 === 0 ? '' : '# pack-refs with: peeled fully-peeled \n';
      const text = render(shuffled, { header, finalNewline: seed % 3 !== 0 });
      for (const branch of branches) {
        expect(await look(text, branch, TINY), `seed ${seed} branch ${branch}`).toEqual(asLookup(oldScan(text, branch)));
      }
    }
  });

  it('over generated files far larger than the real window', async () => {
    for (let seed = 1; seed <= 6; seed += 1) {
      const r = prng(seed);
      const refs: Ref[] = [];
      for (let i = 0; i < 2000; i += 1) {
        const space = SPACES[i % SPACES.length]!;
        refs.push({ name: `${space}n${Math.floor(r() * 1e9).toString(36)}-${i}`, sha: shaOf(r), ...(space === 'refs/tags/ws/' ? { peeled: shaOf(r) } : {}) });
      }
      refs.sort(byteOrder);
      const text = render(refs, { finalNewline: seed % 2 === 0 });
      expect(Buffer.byteLength(text)).toBeGreaterThan(4 * PACKED_WINDOW_BYTES);
      const heads = refs.filter((x) => x.name.startsWith('refs/heads/')).map((x) => x.name.slice('refs/heads/'.length));
      const asked = [heads[0]!, heads.at(-1)!, heads[1]!, ...heads.filter((_, i) => i % 29 === 0), 'ws/none', 'zzz', 'A'];
      for (const branch of asked) {
        expect(await look(text, branch), `seed ${seed} branch ${branch}`).toEqual(asLookup(oldScan(text, branch)));
      }
    }
  });

  it('an empty file, and a file that holds only its header', async () => {
    expect(await look('', 'ws/a')).toEqual({ kind: 'absent' });
    expect(await look(HEADER, 'ws/a')).toEqual({ kind: 'absent' });
  });

  it('a missing file is absent', async () => {
    expect(await lookupPackedRef(async () => ({ ok: false, reason: 'absent' }), 'refs/heads/ws/a')).toEqual({ kind: 'absent' });
  });
});

/** A sorted file large enough to be searched by halves at the real window: `n` branches `ws/b00000`…, each line padded. */
function branchesFile(n: number, shaAt: (i: number) => string = (i) => i.toString(16).padStart(40, '0')): Buffer {
  const lines: string[] = [];
  for (let i = 0; i < n; i += 1) lines.push(`${shaAt(i)} refs/heads/ws/b${String(i).padStart(5, '0')}-${'p'.repeat(60)}`);
  return Buffer.from(`${HEADER}${lines.join('\n')}\n`);
}
const branchName = (i: number): string => `ws/b${String(i).padStart(5, '0')}-${'p'.repeat(60)}`;
const shaNum = (i: number): string => i.toString(16).padStart(40, '0');

describe('lookupPackedRef: never a wrong tip', () => {
  const file = branchesFile(2000);

  it('answers unmeasurable when any read of the search fails, and asks the file again only once', async () => {
    const clean: Calls = { reads: 0, bytes: 0 };
    expect(await look(file, branchName(1234), undefined, clean)).toEqual({ kind: 'found', sha: shaNum(1234) });
    expect(clean.reads).toBeGreaterThan(3);
    // Every read after the first fails for good: one restart, whose first read fails too.
    for (let k = 2; k <= clean.reads; k += 1) {
      let n = 0;
      const inner = readerOf(() => file);
      const got = await lookupPackedRef(async (o, m) => ((n += 1) >= k ? { ok: false, reason: 'unreadable' } : inner(o, m)), `refs/heads/${branchName(1234)}`);
      expect(got, `failing from read ${k}`).toEqual({ kind: 'unmeasurable', why: 'read' });
      expect(n).toBe(k + 1);
    }
  });

  it('says first-read when the very first read fails, and takes no further read', async () => {
    let n = 0;
    const got = await lookupPackedRef(async () => { n += 1; return { ok: false, reason: 'unreadable' }; }, 'refs/heads/ws/a');
    expect(got).toEqual({ kind: 'unmeasurable', why: 'first-read' });
    expect(n).toBe(1);
  });

  /** The file is `before` for the first `swapAt` reads and `after` from then on. */
  const swapping = (before: Buffer, after: Buffer, swapAt: number, ids: readonly [string | undefined, string | undefined]) => {
    let n = 0;
    const now = (): 0 | 1 => (n > swapAt ? 1 : 0);
    const inner = readerOf(() => (now() === 0 ? before : after), () => ids[now()]);
    return { read: (async (o, m) => { n += 1; return inner(o, m); }) as PackedReader, reads: () => n };
  };

  it('restarts once when the file is replaced mid-search, and answers from the new file (size changed, no identity)', async () => {
    const after = branchesFile(2100, (i) => shaNum(i + 50_000));
    for (let swapAt = 1; swapAt <= 4; swapAt += 1) {
      const s = swapping(file, after, swapAt, [undefined, undefined]);
      expect(await lookupPackedRef(s.read, `refs/heads/${branchName(1234)}`), `swap after read ${swapAt}`)
        .toEqual({ kind: 'found', sha: shaNum(51_234) });
    }
  });

  it('notices a same-size replacement by its identity', async () => {
    const after = branchesFile(2000, (i) => shaNum(i + 50_000));
    expect(after.length).toBe(file.length);
    const s = swapping(file, after, 2, ['g1', 'g2']);
    expect(await lookupPackedRef(s.read, `refs/heads/${branchName(1234)}`)).toEqual({ kind: 'found', sha: shaNum(51_234) });
  });

  it('a shrinking replacement, seen as a failed read past the new end, restarts too', async () => {
    const after = branchesFile(300, (i) => shaNum(i + 50_000));
    const s = swapping(file, after, 1, ['g1', 'g2']);
    expect(await lookupPackedRef(s.read, `refs/heads/${branchName(123)}`)).toEqual({ kind: 'found', sha: shaNum(50_123) });
  });

  it('gives up after a second replacement', async () => {
    let n = 0;
    const got = await lookupPackedRef(async (o, m) => {
      n += 1;
      return readerOf(() => file, () => `g${n}`)(o, m);
    }, `refs/heads/${branchName(1234)}`);
    expect(got).toEqual({ kind: 'unmeasurable', why: 'changed' });
    expect(n).toBe(4);
  });

  it('refuses a read whose length disagrees with the size it reports', async () => {
    const short: PackedReader = async (o, m) => {
      const r = await readerOf(() => file)(o, m);
      return r.ok ? { ...r, bytes: r.bytes.subarray(0, r.bytes.length - 1) } : r;
    };
    expect(await lookupPackedRef(short, `refs/heads/${branchName(1)}`)).toEqual({ kind: 'unmeasurable', why: 'first-read' });
  });

  const good = `${'1'.repeat(40)} refs/heads/ws/a`;
  it.each([
    ['a blank line', ''],
    ['a short sha', `${'2'.repeat(39)} refs/heads/ws/b`],
    ['a long sha', `${'2'.repeat(41)} refs/heads/ws/b`],
    ['an upper-case sha', `${'A'.repeat(40)} refs/heads/ws/b`],
    ['a name with a space', `${'2'.repeat(40)} refs/heads/ws/b c`],
    ['no name', `${'2'.repeat(40)} `],
    ['no space after the sha', `${'2'.repeat(40)}xrefs/heads/ws/b`],
    ['a tab after the sha', `${'2'.repeat(40)}\trefs/heads/ws/b`],
    ['a bad peeled line', `^${'2'.repeat(12)}`],
    ['plain junk', 'junk'],
  ])('a malformed line (%s) is unmeasurable, never absent and never found beside it', async (_what, bad) => {
    for (const branch of ['ws/a', 'ws/zz']) {
      expect(await look(`${HEADER}${good}\n${bad}\n`, branch)).toEqual({ kind: 'unmeasurable', why: 'malformed' });
    }
  });

  it('a malformed line that the search by halves lands on is unmeasurable', async () => {
    const text = file.toString('latin1').replace(/^[0-9a-f]{40} refs\/heads\/ws\/b01/gm, (m) => `x${m.slice(1)}`);
    expect(await look(Buffer.from(text, 'latin1'), branchName(1999))).toEqual({ kind: 'unmeasurable', why: 'malformed' });
  });

  it('a line longer than the longest accepted is unmeasurable: in a small file, in a scanned one and under a probe', async () => {
    const long = `${'3'.repeat(40)} refs/heads/${'n'.repeat(PACKED_LINE_MAX_BYTES)}`;
    const tooLong = { kind: 'unmeasurable', why: 'too-long' };
    expect(await look(`${HEADER}${good}\n${long}\n`, 'ws/a')).toEqual(tooLong);
    expect(await look(`${long}\n${file.subarray(HEADER.length).toString()}`, branchName(5))).toEqual(tooLong);
    // Every ref long: whichever line a probe lands on is over the limit.
    const allLong = Array.from({ length: 40 }, (_, i) => `${shaNum(i)} refs/heads/${String(i).padStart(2, '0')}${'n'.repeat(PACKED_LINE_MAX_BYTES)}`);
    expect(await look(`${HEADER}${allLong.join('\n')}\n`, 'ws/a')).toEqual(tooLong);
  });

  it('a line too long for one piece of a scan stops it there, and is not asked for again', async () => {
    const long = `${'3'.repeat(40)} refs/heads/${'n'.repeat(2 * PACKED_CHUNK_BYTES)}`;
    const calls: Calls = { reads: 0, bytes: 0 };
    expect(await look(`${good}\n${long}\n`, 'ws/a', undefined, calls)).toEqual({ kind: 'unmeasurable', why: 'too-long' });
    expect(calls.reads).toBe(2);
  });

  it('a line of exactly the longest accepted length still answers', async () => {
    const name = 'n'.repeat(PACKED_LINE_MAX_BYTES - 41 - 'refs/heads/'.length);
    const lines = [`${'4'.repeat(40)} refs/heads/${name}`, file.subarray(HEADER.length).toString().trimEnd()];
    const text = `${HEADER}${lines.join('\n')}\n`;
    expect(await look(text, name)).toEqual({ kind: 'found', sha: '4'.repeat(40) });
  });
});

/** Lines of other branches totalling exactly `bytes`, newlines included, each short enough for `TINY`. */
function fill(bytes: number, tag: string): string {
  const n = Math.ceil(bytes / 90);
  const each = Math.floor(bytes / n);
  let out = '';
  for (let i = 0; i < n; i += 1) {
    const length = i === n - 1 ? bytes - each * (n - 1) : each;
    const name = `refs/heads/${tag}${String(i).padStart(3, '0')}`;
    out += `${shaNum(i)} ${name}${'x'.repeat(length - 42 - name.length)}\n`;
  }
  return out;
}

// Where no identity is sent, a same-size replacement cannot be seen. What still holds then: a sha is named only by a
// line one read holds whole, so the answer is the old tip, the new tip or none, never a sha from one file beside a name
// from the other.
describe('lookupPackedRef: the line that decides lies whole inside one read', () => {
  const PLAIN = '# pack-refs with: peeled fully-peeled \n';
  const OLD = '1'.repeat(40);
  const NEW = '2'.repeat(40);
  const asked = 'refs/heads/ws/asked';

  /** `before` for the first `swapAt` reads, `after` from then on, with no identity either way. */
  const unseen = (before: string, after: string, swapAt: number): PackedReader => {
    expect(Buffer.byteLength(after)).toBe(Buffer.byteLength(before));
    let n = 0;
    const inner = readerOf(() => Buffer.from(n > swapAt ? after : before), () => undefined);
    return (o, m) => { n += 1; return inner(o, m); };
  };

  it('scanned in pieces, a line across a piece\'s edge is never joined from two files', async () => {
    // The line starts 45 bytes before the first read ends: its whole sha is in that read, its name's end in the next.
    const at = (sha: string, branch: string): string => `${PLAIN}${fill(355 - PLAIN.length, 'f')}${sha} refs/heads/ws/${branch}\n${fill(600, 'g')}`;
    const got = await lookupPackedRef(unseen(at(OLD, 'other'), at(NEW, 'asked'), 1), asked, TINY);
    expect(got).toEqual({ kind: 'found', sha: NEW });
  });

  it('scanned in pieces, a replacement whose lines start elsewhere is noticed and read again from the start', async () => {
    const before = `${PLAIN}${fill(700, 'f')}`;
    const line = `${NEW} ${asked}\n`;
    const after = `${PLAIN}${fill(460, 'g')}${line}${fill(700 - 460 - line.length, 'h')}`;
    expect(await lookupPackedRef(unseen(before, after, 1), asked, TINY)).toEqual({ kind: 'found', sha: NEW });
  });

  /** One hundred branches; `lean` moves every line between the first and the last by one byte and keeps the size. */
  const sorted = (shaBase: number, lean: boolean): string => {
    const lines = Array.from({ length: 100 }, (_, i) => `${shaNum(shaBase + i)} refs/heads/ws/c${String(i).padStart(3, '0')}-ppp`);
    if (lean) { lines[0] = `${lines[0]!}p`; lines[99] = lines[99]!.slice(0, -1); }
    return `${HEADER}${lines.join('\n')}\n`;
  };
  const name = (i: number): string => `refs/heads/ws/c${String(i).padStart(3, '0')}-ppp`;

  it('searched by halves, a swap after any read names the old tip, the new tip or nothing', async () => {
    for (const lean of [false, true]) {
      for (let swapAt = 1; swapAt <= 6; swapAt += 1) {
        for (let i = 1; i < 99; i += 1) {
          const got = await lookupPackedRef(unseen(sorted(0, false), sorted(1000, lean), swapAt), name(i), TINY);
          if (got.kind === 'found') expect([shaNum(i), shaNum(1000 + i)], `lean ${lean} swap ${swapAt} ref ${i}`).toContain(got.sha);
        }
      }
    }
  });

  it('searched by halves, a last read that no longer starts after a newline starts the search again', async () => {
    // A branch off the middle, so the search halves several times before its last read.
    let reads = 0;
    const inner = readerOf(() => Buffer.from(sorted(0, false)));
    await lookupPackedRef((o, m) => { reads += 1; return inner(o, m); }, name(37), TINY);
    expect(reads).toBeGreaterThan(3);
    const got = await lookupPackedRef(unseen(sorted(0, false), sorted(1000, true), reads - 1), name(37), TINY);
    expect(got).toEqual({ kind: 'found', sha: shaNum(1037) });
  });
});

// The edges of the search by halves: a wrong one answers "absent" for a branch that exists.
describe('lookupPackedRef: every position', () => {
  const nameOf = (i: number, pad: string): string => `refs/heads/ws/b${String(i).padStart(2, '0')}${pad}`;

  it('each ref of a sorted file, at every alignment of its lines against the probes, with and without a final newline', async () => {
    // The first and the last line grow byte by byte, apart, so line starts fall on, before and after each probe.
    for (let head = 0; head <= 36; head += 1) {
      for (let tail = 0; tail <= 36; tail += 1) {
        const n = 12;
        const refs: Ref[] = Array.from({ length: n }, (_, i) => ({
          name: nameOf(i, 'x'.repeat(i === 0 ? head : i === n - 1 ? tail : 0)), sha: shaNum(i + 1),
        }));
        const text = render(refs, { finalNewline: (head + tail) % 2 === 0 });
        const buf = Buffer.from(text);
        const read = readerOf(() => buf);
        for (const x of refs) {
          expect(await lookupPackedRef(read, x.name, TINY), `${head}/${tail} ${x.name}`).toEqual({ kind: 'found', sha: x.sha });
          expect(await lookupPackedRef(read, `${x.name}-`, TINY), `${head}/${tail} after ${x.name}`).toEqual({ kind: 'absent' });
        }
        expect(await lookupPackedRef(read, 'refs/heads/a', TINY)).toEqual({ kind: 'absent' });
      }
    }
  });

  it('any full ref name, those after the peeled tags included', async () => {
    for (let seed = 1; seed <= 250; seed += 1) {
      const { refs } = generate(seed);
      const buf = Buffer.from(render(refs, { finalNewline: seed % 3 !== 0 }));
      for (const x of refs) {
        expect(await lookupPackedRef(readerOf(() => buf), x.name, TINY), `seed ${seed} ${x.name}`).toEqual({ kind: 'found', sha: x.sha });
      }
    }
  });

  it('every peeled tag, and every ref after the tags', async () => {
    // Each tag line is followed by its `^` line, so a probe lands before one at nearly every step.
    const tags: Ref[] = Array.from({ length: 60 }, (_, i) => ({ name: `refs/tags/v${String(i).padStart(2, '0')}`, sha: shaNum(i + 1), peeled: shaNum(500 + i) }));
    const later: Ref[] = Array.from({ length: 6 }, (_, i) => ({ name: `refs/ws-attic/a${i}`, sha: shaNum(900 + i) }));
    const buf = Buffer.from(render([...tags, ...later]));
    for (const x of [...tags, ...later]) {
      expect(await lookupPackedRef(readerOf(() => buf), x.name, TINY), x.name).toEqual({ kind: 'found', sha: x.sha });
    }
  });

  it('the last line with no final newline: read whole, scanned in pieces, searched by halves and from a text', async () => {
    const lines = Array.from({ length: 30 }, (_, i) => `${shaNum(i + 1)} ${nameOf(i, '')}`);
    const last = { kind: 'found', sha: shaNum(30) };
    for (const [header, limits] of [[HEADER, undefined], ['', TINY], [HEADER, TINY]] as const) {
      expect(await look(`${header}${lines.join('\n')}`, 'ws/b29', limits), `${header.length} ${limits === undefined}`).toEqual(last);
    }
    expect(lookupPackedText(`${HEADER}${lines.join('\n')}`, 'refs/heads/ws/b29')).toEqual(last);
  });
});

describe('lookupPackedRef: byte order', () => {
  it('finds names that a locale compare would order differently', async () => {
    const special = ['ws/A', 'ws/B9', 'ws/_u', 'ws/a', 'ws/a-b', 'ws/a.b', 'ws/a/b', 'ws/a0', 'ws/b'];
    const refs: Ref[] = special.map((n, i) => ({ name: `refs/heads/${n}`, sha: shaNum(i + 1) }));
    for (let i = 0; i < 900; i += 1) refs.push({ name: `refs/heads/ws/${'CXcx'[i % 4]}-filler-${String(i).padStart(4, '0')}`, sha: shaNum(1000 + i) });
    refs.sort(byteOrder);
    const text = render(refs);
    for (const [i, n] of special.entries()) {
      expect(await look(text, n, TINY), n).toEqual({ kind: 'found', sha: shaNum(i + 1) });
    }
  });
});

describe('lookupPackedRef: a file with no sorted trait is never searched by halves', () => {
  const reversed = (header: string): string => {
    const lines: string[] = [];
    for (let i = 799; i >= 0; i -= 1) lines.push(`${shaNum(i)} refs/heads/${branchName(i)}`);
    return `${header}${lines.join('\n')}\n`;
  };

  it.each([
    ['no header', ''],
    ['a header without the trait', '# pack-refs with: peeled fully-peeled \n'],
    ['a header whose trait only contains the word', '# pack-refs with: peeled unsorted \n'],
    ['the word in another comment', '# sorted\n'],
  ])('%s: every branch of a reversed file is still found', async (_what, header) => {
    const text = reversed(header);
    expect(Buffer.byteLength(text)).toBeGreaterThan(4 * PACKED_WINDOW_BYTES);
    for (const i of [0, 1, 400, 798, 799]) expect(await look(text, branchName(i))).toEqual({ kind: 'found', sha: shaNum(i) });
    expect(await look(text, 'ws/none')).toEqual({ kind: 'absent' });
  });

  it('over the scan limit it answers unmeasurable after one read', async () => {
    const line = `${'5'.repeat(40)} refs/heads/ws/${'f'.repeat(80)}\n`;
    const text = Buffer.from(line.repeat(Math.ceil((PACKED_UNSORTED_MAX_BYTES + 1) / line.length)));
    const calls: Calls = { reads: 0, bytes: 0 };
    expect(await look(text, 'ws/a', undefined, calls)).toEqual({ kind: 'unmeasurable', why: 'unsorted-too-large' });
    expect(calls.reads).toBe(1);
  });
});

describe('lookupPackedRef: bounded', () => {
  const file = branchesFile(2000);

  it('stops at the cap on reads', async () => {
    const calls: Calls = { reads: 0, bytes: 0 };
    expect(await look(file, branchName(1234), { maxReads: 3 }, calls)).toEqual({ kind: 'unmeasurable', why: 'budget' });
    expect(calls.reads).toBe(3);
  });

  it('stops at the cap on bytes, and never asks for more than it', async () => {
    const calls: Calls = { reads: 0, bytes: 0 };
    const cap = 2 * PACKED_WINDOW_BYTES + 100;
    expect(await look(file, branchName(1234), { maxBytes: cap }, calls)).toEqual({ kind: 'unmeasurable', why: 'budget' });
    expect(calls.bytes).toBeLessThanOrEqual(cap);
  });

  it('holds its stated caps', () => {
    expect([PACKED_WINDOW_BYTES, PACKED_LINE_MAX_BYTES, PACKED_UNSORTED_MAX_BYTES, PACKED_MAX_READS, PACKED_MAX_BYTES])
      .toEqual([16_384, 4_096, 8_388_608, 80, 20_971_520]);
  });

  it('on 450,000 refs: a few dozen reads at most and well under a megabyte, whatever is asked', async () => {
    // Line lengths that make the file over 100 MB, with most refs outside `refs/heads` on both sides of it.
    const TOTAL = 450_000;
    const HEADS = 2_000;
    const PAD = 'r'.repeat(200);
    const nameAt = (i: number): string => {
      const k = String(i).padStart(7, '0');
      return i < 200_000 ? `refs/attic/${k}-${PAD}` : i < 200_000 + HEADS ? `refs/heads/ws/${k}-${PAD}` : `refs/ws-attic/${k}-${PAD}`;
    };
    const buf = Buffer.alloc(TOTAL * 280);
    let at = buf.write(HEADER, 0, 'latin1');
    for (let i = 0; i < TOTAL; i += 1) at += buf.write(`${shaNum(i)} ${nameAt(i)}\n`, at, 'latin1');
    const big = buf.subarray(0, at);
    expect(big.length).toBeGreaterThan(100 * 1024 * 1024);

    let maxReads = 0;
    let maxBytes = 0;
    const asked: Array<[string, PackedLookup]> = [200_000, 200_001, 200_777, 201_000, 200_000 + HEADS - 1]
      .map((i): [string, PackedLookup] => [nameAt(i).slice('refs/heads/'.length), { kind: 'found', sha: shaNum(i) }]);
    asked.push(['A-before-every-branch', { kind: 'absent' }], ['ws/0200500-absent', { kind: 'absent' }], ['zzz', { kind: 'absent' }]);
    for (const [branch, want] of asked) {
      const calls: Calls = { reads: 0, bytes: 0 };
      expect(await look(big, branch, undefined, calls), branch.slice(0, 20)).toEqual(want);
      maxReads = Math.max(maxReads, calls.reads);
      maxBytes = Math.max(maxBytes, calls.bytes);
    }
    console.log(`packed lookup, ${TOTAL} refs, ${big.length} bytes: at most ${maxReads} reads, ${maxBytes} bytes asked`);
    expect(maxReads).toBeLessThanOrEqual(16);
    expect(maxBytes).toBeLessThanOrEqual(16 * PACKED_WINDOW_BYTES);
  });
});

describe('lookupPackedText: the whole-read arm reads by the same rules', () => {
  it('answers what the old loop answered for a well-formed file', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const { refs, branches } = generate(seed);
      const text = render(refs, { finalNewline: seed % 3 !== 0 });
      for (const branch of branches) expect(lookupPackedText(text, `refs/heads/${branch}`)).toEqual(asLookup(oldScan(text, branch)));
    }
  });
});
