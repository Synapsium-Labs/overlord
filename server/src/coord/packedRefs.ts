/**
 * ONE REF IN GIT'S PACKED REFS FILE, looked up with bounded reads (#5695). Pure: the caller hands in the reader, and
 * this file decides what to read and what the bytes say. The file holds every packed ref of a repository and can be
 * larger than one frame of the agent link, so it is never carried whole to find one line.
 *
 * git writes `# pack-refs with: peeled fully-peeled sorted` on the first line. With `sorted`, the records are ordered by
 * the BYTES of the ref name (`strcmp`, never a locale), so the name is found by halving byte ranges. Without it the file
 * is never halved: it is scanned in pieces up to `PACKED_UNSORTED_MAX_BYTES`, and above that the answer is unmeasurable.
 * That scan is there because answering nothing for every such file would take away an answer a small one has always had.
 *
 * THE ONE ANSWER THAT NAMES A SHA comes from a whole line whose ref name equals the one asked for, byte for byte. A
 * failed read, a file that changed between two reads, a line over `PACKED_LINE_MAX_BYTES` or a line git would not
 * write is `unmeasurable`, never `absent`.
 *
 * ONE READ DECIDES. A line is judged only where one read holds it whole, between two newlines of that read (or the start
 * or end of the file): a sha from one read is never put beside a name from another. That is what holds when the reader
 * sends no identity and a replacement keeps the size, as a repack after one moved branch often does: such a swap cannot
 * be seen, so the answer may be the old tip, the new tip or none, and never another branch's.
 *
 * ONE RESTART. git replaces this file by a rename, and any deletion of a packed ref rewrites it, so a replacement in the
 * middle of a search is ordinary and one of them must not refuse the question. It shows as a different size or identity,
 * as a failed read when the new file is shorter than the offset asked, or as a read that no longer starts after a newline
 * where the file before it had one. Any of these restarts the search once, from the header, on the same budget; a second
 * one answers `unmeasurable`.
 */

import type { ReadFailure } from '../../../shared/agent-protocol.js';   // L0 vocabulary, declared once

/** The bytes one probe asks for, and the size up to which a file is read whole and scanned line by line. */
export const PACKED_WINDOW_BYTES = 16 * 1024;
/** The longest line accepted, without its newline. A ref is a path under `.git`, so this is a path's length. */
export const PACKED_LINE_MAX_BYTES = 4096;
/** The piece a file with no `sorted` trait is scanned in. */
export const PACKED_CHUNK_BYTES = 256 * 1024;
/** The largest file with no `sorted` trait that is scanned at all. */
export const PACKED_UNSORTED_MAX_BYTES = 8 * 1024 * 1024;
/** The most reads one lookup makes, the restart's included. */
export const PACKED_MAX_READS = 80;
/** The most bytes one lookup asks for, the restart's included. */
export const PACKED_MAX_BYTES = 20 * 1024 * 1024;
/**
 * The largest file the caller may still ask for WHOLE, when the first byte read failed (an agent too old to answer one).
 * The link drops the connection for a frame over 104,857,600 bytes (`ws`'s default `maxPayload`, which the client leaves
 * as it is). The whole read's frame is the file as a JSON string: one more byte for each newline, and git's shortest line
 * is a 42-byte peeled one, so at 96 MiB the frame is at most 103,060,100 bytes, 1.7 MiB under.
 */
export const PACKED_WHOLE_READ_MAX_BYTES = 96 * 1024 * 1024;

export interface PackedLimits {
  readonly window: number;
  readonly line: number;
  readonly chunk: number;
  readonly unsortedMax: number;
  readonly maxReads: number;
  readonly maxBytes: number;
}

const LIMITS: PackedLimits = {
  window: PACKED_WINDOW_BYTES, line: PACKED_LINE_MAX_BYTES, chunk: PACKED_CHUNK_BYTES,
  unsortedMax: PACKED_UNSORTED_MAX_BYTES, maxReads: PACKED_MAX_READS, maxBytes: PACKED_MAX_BYTES,
};

/**
 * THE PORT. At most `maxBytes` bytes of the file from `offset`, with the file's size, and `ident`, an opaque token
 * naming the file the bytes came from, when the reader can name it.
 * Failure contract: never rejects; `absent` only for a file proven not to be there, every other failure (an `offset`
 * past the end included) `unreadable`; an `ok` answer holds exactly `min(maxBytes, size - offset)` bytes.
 */
export type PackedReader = (offset: number, maxBytes: number) => Promise<PackedRead>;
export type PackedRead =
  | { ok: true; bytes: Uint8Array; size: number; ident?: string }
  | { ok: false; reason: ReadFailure };

export type PackedUnmeasurable =
  /** The very first read of the lookup failed: the reader may be one that cannot answer a byte read at all. */
  | 'first-read'
  | 'read'
  | 'changed'
  | 'malformed'
  | 'too-long'
  | 'unsorted-too-large'
  | 'budget';

export type PackedLookup =
  | { kind: 'found'; sha: string }
  /** Measured: the file, or the record, is not there. */
  | { kind: 'absent' }
  | { kind: 'unmeasurable'; why: PackedUnmeasurable };

const NEWLINE = 10;
const ABSENT: PackedLookup = { kind: 'absent' };

/** How a search stops early. Private: it never leaves this file. */
class Stop {
  constructor(readonly answer: PackedLookup) {}
}
const stop = (why: PackedUnmeasurable): never => { throw new Stop({ kind: 'unmeasurable', why }); };

type Line =
  /** A comment or a peeled `^` line: it names no ref. */
  | { kind: 'skip' }
  | { kind: 'ref'; sha: string; name: Uint8Array }
  | { kind: 'malformed' };

const isHex = (b: Uint8Array, from: number, to: number): boolean => {
  for (let i = from; i < to; i += 1) {
    const c = b[i]!;
    if (!((c >= 0x30 && c <= 0x39) || (c >= 0x61 && c <= 0x66))) return false;
  }
  return true;
};
/** Space, tab and carriage return: what may trail a name. */
const isTrailing = (c: number): boolean => c === 0x20 || c === 0x09 || c === 0x0d;

/** One line without its newline: `<40 hex> <name>`, `^<40 hex>`, or a `#` comment. Anything else is malformed. */
function parseLine(line: Uint8Array): Line {
  let end = line.length;
  while (end > 0 && isTrailing(line[end - 1]!)) end -= 1;
  if (line[0] === 0x23) return { kind: 'skip' };                      // '#'
  if (line[0] === 0x5e) return end === 41 && isHex(line, 1, 41) ? { kind: 'skip' } : { kind: 'malformed' };   // '^'
  if (end < 42 || line[40] !== 0x20 || !isHex(line, 0, 40)) return { kind: 'malformed' };
  for (let i = 41; i < end; i += 1) if (line[i]! <= 0x20 || line[i] === 0x7f) return { kind: 'malformed' };
  return { kind: 'ref', sha: String.fromCharCode(...line.subarray(0, 40)), name: line.subarray(41, end) };
}

/** `strcmp` on the bytes: the order git sorts the file in. */
function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) if (a[i] !== b[i]) return a[i]! - b[i]!;
  return a.length - b.length;
}

/** A line the search has read whole. Over-long and malformed stop the search. */
function accept(line: Uint8Array, max: number): Exclude<Line, { kind: 'malformed' }> {
  if (line.length > max) return stop('too-long');
  const parsed = parseLine(line);
  return parsed.kind === 'malformed' ? stop('malformed') : parsed;
}

/** A line-by-line scan, one read at a time. Every line is validated, the ones after a match included. */
function scanner(target: Uint8Array, max: number): { lines(bytes: Uint8Array, at: number, last: boolean): number; answer(): PackedLookup } {
  let hit: string | null = null;
  return {
    /**
     * Judges every line from `at` that THIS read holds whole (`last`: the read ends where the file does, so a line with
     * no newline is whole too), and answers where the first line it did not judge starts.
     */
    lines(bytes, at, last) {
      let p = at;
      while (p < bytes.length) {
        let end = bytes.indexOf(NEWLINE, p);
        if (end < 0) {
          if (!last) break;
          end = bytes.length;
        }
        const parsed = accept(bytes.subarray(p, end), max);
        if (parsed.kind === 'ref' && hit === null && compareBytes(parsed.name, target) === 0) hit = parsed.sha;
        p = end + 1;
      }
      return p;
    },
    answer: () => (hit === null ? ABSENT : { kind: 'found', sha: hit }),
  };
}

/** True when the first line is git's header and names the `sorted` trait as a word of its own. */
function saysSorted(first: Uint8Array): boolean {
  const m = /^# pack-refs with:(.*)$/.exec(new TextDecoder().decode(first));
  return m !== null && m[1]!.trim().split(' ').includes('sorted');
}

type Get = (offset: number, maxBytes: number) => Promise<{ bytes: Uint8Array; size: number }>;

/**
 * A read for lines that start at `at`, beginning at the newline before them: the answer's first byte is that newline and
 * its lines start at index 1. Any other first byte means the file changed under the search.
 */
async function fromNewline(get: Get, at: number, length: number): Promise<Uint8Array> {
  const { bytes } = await get(at - 1, length);
  if (bytes[0] !== NEWLINE) stop('changed');
  return bytes;
}

/**
 * Binary search over byte offsets. Invariant: `lo` is the start of a line, and the record asked for, if the file holds
 * it, starts in `[lo, hi)`. Each probe moves `lo` past the middle or `hi` down to it.
 */
async function halve(get: Get, target: Uint8Array, start: number, size: number, lim: PackedLimits): Promise<PackedLookup> {
  let lo = start;
  let hi = size;
  while (hi - lo > lim.window) {
    const mid = lo + Math.floor((hi - lo) / 2);
    const from = mid - 1;                                             // so a line that starts exactly at `mid` is seen
    const { bytes } = await get(from, lim.window);
    const eof = from + bytes.length === size;
    const cut = bytes.indexOf(NEWLINE);                               // the end of the line `mid - 1` sits in
    if (cut < 0 || cut > lim.line) stop('too-long');
    let p = cut + 1;
    for (;;) {
      if (from + p >= hi) { hi = mid; break; }                        // no record starts in [mid, hi)
      let end = bytes.indexOf(NEWLINE, p);
      if (end < 0) end = eof ? bytes.length : stop('too-long');
      const parsed = accept(bytes.subarray(p, end), lim.line);
      if (parsed.kind === 'skip') { p = end + 1; continue; }
      const order = compareBytes(parsed.name, target);
      if (order === 0) return { kind: 'found', sha: parsed.sha };
      if (order < 0) lo = from + end + 1; else hi = mid;
      break;
    }
  }
  if (lo >= hi) return ABSENT;
  // The last range: every line that starts before `hi`, each at most one line's length past it.
  const bytes = await fromNewline(get, lo, hi - lo + lim.line + 2);
  const from = lo - 1;
  const eof = from + bytes.length === size;
  for (let p = 1; from + p < hi;) {
    let end = bytes.indexOf(NEWLINE, p);
    if (end < 0) end = eof ? bytes.length : stop('too-long');
    const parsed = accept(bytes.subarray(p, end), lim.line);
    if (parsed.kind === 'ref' && compareBytes(parsed.name, target) === 0) return { kind: 'found', sha: parsed.sha };
    p = end + 1;
  }
  return ABSENT;
}

/** One pass over one version of the file. */
async function search(get: Get, target: Uint8Array, lim: PackedLimits): Promise<PackedLookup> {
  const head = await get(0, lim.window);
  const { size } = head;
  const scan = scanner(target, lim.line);
  if (size <= lim.window) {                                            // the whole file is in hand
    scan.lines(head.bytes, 0, true);
    return scan.answer();
  }
  const nl = head.bytes.indexOf(NEWLINE);
  if (nl >= 0 && saysSorted(head.bytes.subarray(0, nl))) return halve(get, target, nl + 1, size, lim);
  if (size > lim.unsortedMax) return stop('unsorted-too-large');
  // In pieces, each one starting at the first line the piece before did not hold whole (`chunk` > `line` + 2).
  let bytes = head.bytes;
  let from = 0;
  for (let at = 0; ;) {
    const last = from + bytes.length === size;
    const next = from + scan.lines(bytes, at - from, last);
    if (last) return scan.answer();
    if (next === at) stop('too-long');                                 // one read did not hold even one line
    at = next;
    from = at - 1;
    bytes = await fromNewline(get, at, lim.chunk);
  }
}

/** `refName` is the full name (`refs/heads/<branch>`); a tag of the same short name is another name. */
export async function lookupPackedRef(
  read: PackedReader, refName: string, limits: Partial<PackedLimits> = {},
): Promise<PackedLookup> {
  const lim: PackedLimits = { ...LIMITS, ...limits };
  const target = new TextEncoder().encode(refName);
  let reads = 0;
  let asked = 0;

  /** One pass's reads: each must name the same file as its first. */
  const pass = (): Get => {
    let first: { size: number; ident: string | undefined } | null = null;
    return async (offset, maxBytes) => {
      if (reads + 1 > lim.maxReads || asked + maxBytes > lim.maxBytes) stop('budget');
      const opening = reads === 0;
      reads += 1;
      asked += maxBytes;
      const r = await read(offset, maxBytes);
      if (!r.ok) {
        if (r.reason === 'absent' && first === null) throw new Stop(ABSENT);
        return stop(opening ? 'first-read' : 'read');
      }
      if (first !== null && (r.size !== first.size || r.ident !== first.ident)) stop('changed');
      if (r.bytes.length !== Math.min(maxBytes, r.size - offset)) stop(opening ? 'first-read' : 'read');
      // An empty answer carries no identity, and only the first read of an empty file is one.
      first ??= { size: r.size, ident: r.ident };
      return { bytes: r.bytes, size: r.size };
    };
  };

  for (let restarted = false; ; restarted = true) {
    try {
      return await search(pass(), target, lim);
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      const moved = e.answer.kind === 'unmeasurable' && (e.answer.why === 'changed' || e.answer.why === 'read');
      if (!moved || restarted) return e.answer;
    }
  }
}

/** The same rules over a file already in hand whole: the caller's arm for a reader that cannot answer byte reads. */
export function lookupPackedText(text: string, refName: string): PackedLookup {
  const scan = scanner(new TextEncoder().encode(refName), PACKED_LINE_MAX_BYTES);
  try {
    scan.lines(new TextEncoder().encode(text), 0, true);
    return scan.answer();
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    return e.answer;
  }
}
