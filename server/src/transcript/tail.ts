import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { helperFactsOf, parseTranscriptLine, type HelperFact } from './parse.js';
import type { FleetIO } from '../io.js';
import type { ChatEvent } from '../../../shared/api.js';
import { READ_FROM_MAX_BYTES } from '../../../shared/agent-protocol.js';

// Read at most the last 1 MB of a transcript for the backlog, not the whole
// file. Transcripts reach tens of MB (project-d was 17.9 MB for the last 50
// events); reading them whole through the agent RPC ballooned the agent's RSS
// to ~1.9 GB and stalled its event loop. 1 MB comfortably covers BACKLOG_N=50
// events even at large (multi-KB) line sizes. Since wave 171 it is read as four bounded byte reads of the agent link's
// read cap, so every read can carry the identity of the file it read (`MeasuredByteRangeRead`'s `ident`).
const BACKLOG_TAIL_BYTES = 4 * READ_FROM_MAX_BYTES;

/** The boundary witness's most bytes: a bounded run of the file beginning at the anchor, hashed (desktop polish wave 171). */
export const WITNESS_MAX_BYTES = 4096;

/** What an older page is bound to (desktop polish wave 171): present on a backlog only when ALL of it was measured. `ident`
 *  is the one identity token every read of the window carried (server-internal: never sent to a browser); `anchor` is the
 *  byte offset where the oldest record the backlog covers begins, a proven record start (offset 0, or the byte before it
 *  is a newline the window read); `witness` hashes the `len` bytes beginning at the anchor (sha256, hex). */
export interface OlderBinding {
  ident: string;
  anchor: number;
  witness: { len: number; sha256: string };
}

/**
 * What `readBacklog` answers. THREE facts, not one:
 *   - `events`/`offset` as before;
 *   - `missing` — no {mtimeMs,size} came back for `file`. Byte-identical in
 *     meaning to `io.stat(file) === null`, which is what the `backlog` frame's
 *     own `missing` was derived from at `sessionws.ts:598` before this type
 *     existed, so the wire field's meaning does not move;
 *   - `measured` — false when that failure was NOT a proven absence. An
 *     UNMEASURED absence rendered as a confident empty chat is the defect
 *     D-114 closes, and `searchComplete` on the same frame already refuses it
 *     on the readdir side (`shared/api.ts`'s `backlog` docstring).
 */
export interface BacklogRead {
  events: ChatEvent[];
  offset: number;
  missing: boolean;
  measured: boolean;
  /** The tailer's SECOND output (session helpers H1b, D-8862): the helper facts of every whole line in the window read, not
   *  only the last `lastN` events' (they cost no read). Absent when there is none, so a read with none is what it was. */
  helpers?: HelperFact[];
  /** Where the tailer's reading begins (session helpers H1c, D-8873): the start scan's seam, so it reads only the bytes before
   *  it (`workflows/helperScan.ts`). The window's first byte; the file's size when the window could not be read, so the scan
   *  still reads what the window would have (review 3067 F5, HF1, D-8876); 0 for an empty file. Absent only when no file
   *  was measured (`missing`), so one absence no longer stands for absent, empty and unread. */
  scanEnd?: number;
  /** The partial line the window began inside, which the backlog drops and the scan joins to its head; absent at offset 0. */
  cut?: string;
  /** Desktop polish wave 171: what an older page may bind to. Absent when any of it was not measured. */
  older?: OlderBinding;
}

const decoder = new TextDecoder();

/**
 * Return the last `lastN` events plus the byte offset a tailer should resume at, reading only the file's tail, and say
 * whether the answer rests on a completed measurement.
 *
 * THE SEAM (desktop polish wave 171). The window is framed in BYTES into whole records (a record is a line that ends in a
 * newline the window read). The backlog begins at a record start: the record holding the oldest of the last `lastN` events
 * is emitted whole, so the backlog may exceed `lastN` by the rest of that one record. An unterminated last line is not a
 * record: it is neither parsed nor counted, and the offset is held at the end of the last whole record, so the tailer
 * delivers that line whole once its newline lands (the coordinator's ruling on run 3609's ask). A window with no newline
 * at all after a non-zero start lies wholly inside one record; it frames nothing and its offset stays the file's size, as
 * before. The decoded fallback (`decodedBacklog`) keeps the same record rule and offset hold (its offset counted by
 * `recordsEndOf`), but cuts its events at exactly `lastN`, as main always has, rather than at a record start.
 */
export async function readBacklog(io: FleetIO, file: string, lastN: number): Promise<BacklogRead> {
  // Reads of one window that carry two different identity tokens, or a token beside none, are not shown to be one file
  // (review 3643 F2): the window is read once more from a fresh stat, and a second split is unmeasured, never a spliced
  // window answered as measured. A window whose reads all carry none stays joined (`readWindow`).
  for (let attempt = 1; ; attempt += 1) {
    const st = await io.statMeasured(file);
    if (!st.ok) return { events: [], offset: 0, missing: true, measured: st.reason === 'absent' };
    if (st.size === 0) return { events: [], offset: 0, missing: false, measured: true, scanEnd: 0 };
    const start = Math.max(0, st.size - BACKLOG_TAIL_BYTES);
    const w = await readWindow(io, file, start, st.size);
    if (w.kind === 'decoded') {
      // A decoded read that came back short of its size is a window that was cut during the read (`decodedBacklog`, D-9860):
      // read once more from a fresh stat, sharing the split's attempt count, so a split then a shrink is unmeasured too.
      const d = await decodedBacklog(io, file, start, st.size, lastN);
      if (d !== 'shrank') return d;
      if (attempt < 2) continue;
      return unmeasuredAfter(io, file);
    }
    if (w.kind === 'absent') return unreadBacklog(true, st.size);
    if (w.kind === 'split' && attempt < 2) continue;
    if (w.kind === 'split') return unmeasuredAfter(io, file);
    return frameBacklog(w.bytes, w.ident, start, st.size, lastN);
  }
}

/** The answer when a window was read twice and not shown to be one file's bytes (a second split, or a second shrink). The
 *  offset the tailer starts at comes from a stat of the file as it stands now, never the first one's. */
async function unmeasuredAfter(io: FleetIO, file: string): Promise<BacklogRead> {
  const now = await io.statMeasured(file);
  if (!now.ok) return { events: [], offset: 0, missing: true, measured: now.reason === 'absent' };
  return unreadBacklog(false, now.size);
}

/** The answer when the window's bytes never came. Absent HERE is a real race — the file was stat'd and then unlinked —
 *  and it is a MEASUREMENT, so it reports as missing-and-measured. Unreadable is the opposite: the file is still there
 *  and its bytes never came, so `missing` stays false and `measured` goes false, which is what stops the PWA rendering an
 *  empty chat over a transcript nobody could read — the empty-backlog-with-a-real-offset defect this replaced (D-1403). */
const unreadBacklog = (absent: boolean, size: number): BacklogRead =>
  ({ events: [], offset: size, missing: absent, measured: absent, ...(absent ? {} : { scanEnd: size }) });

type Window =
  | { kind: 'ok'; bytes: Uint8Array; ident: string | null }
  | { kind: 'split' }
  | { kind: 'decoded' }
  | { kind: 'absent' };

/** The window `[start, size)` as bounded byte reads of the agent link's read cap, issued together: the ranges are known
 *  once the size is, so the window costs one round trip after the stat, as main's one read did (review 3643 A5). `ident`
 *  is the one token every read carried, or `null` when NO read carried one (an older agent, or a filesystem with no birth
 *  time). A read the byte reader could not answer (`unreadable`: an agent that predates the byte field among the causes,
 *  review 3643 F1) asks main's read (`decoded`), and so does a read that answered fewer bytes than its range: the file
 *  shrank after the server's stat (the local adapter answers that short too, or `unreadable` when the shrink falls after
 *  its own path stat), so both adapters fall back alike. Reads that do not all agree on the file are a `split`: two different tokens, or one read
 *  that carried a token beside one that carried none (a tokenless read cannot be shown to be the same file, so a window
 *  read across a replacement of the file is never joined). */
async function readWindow(io: FleetIO, file: string, start: number, size: number): Promise<Window> {
  const ranges: Array<[number, number]> = [];
  for (let at = start; at < size; at += READ_FROM_MAX_BYTES) ranges.push([at, Math.min(READ_FROM_MAX_BYTES, size - at)]);
  const answers = await Promise.all(ranges.map(([at, want]) => io.readFileFromBytesMeasured(file, at, want)));
  if (answers.some((r) => !r.ok && r.reason === 'absent')) return { kind: 'absent' };
  const bytes = new Uint8Array(size - start);
  const tokens = new Set<string>();
  let unmarked = false;
  for (const [n, r] of answers.entries()) {
    // Any other unreadable read, and a short one, ask main's read (the absent answers were taken above).
    if (!r.ok || r.bytes.length !== ranges[n]![1]) return { kind: 'decoded' };
    bytes.set(r.bytes, ranges[n]![0] - start);
    if (r.ident === undefined) unmarked = true;
    else tokens.add(r.ident);
  }
  if (tokens.size > 1 || (tokens.size > 0 && unmarked)) return { kind: 'split' };
  return { kind: 'ok', bytes, ident: tokens.size === 0 ? null : [...tokens][0]! };
}

/** Main's backlog, for a window the byte reader could not answer (review 3643 F1) or answered short (the file shrank
 *  between the server's stat and the agent's open): one decoded read from `start`, under the record rule `frameBacklog`
 *  keeps (THE SEAM, above): exactly the last `lastN` events of the whole records after the partial head (main's cut, not a
 *  record start), and no paging. An
 *  unterminated last line is not a record: neither parsed for events nor for helper facts, and the offset is held at the
 *  end of the last whole record (`recordsEndOf`), so the tailer delivers that line whole once its newline lands. Its own
 *  failure is the window's: a file that really is unreadable stays unreadable.
 *
 *  The read is checked against its size before it is trusted (desktop polish wave 260 item 3, D-9860: the plan's departure
 *  from main, whose offset was worked out from the size beside data a cut file had left short), in this order, each answering
 *  `'shrank'`, which `readBacklog` reads once more from a fresh stat:
 *   1. the pure check: decoding never makes text shorter in bytes (a whole character keeps its length, a broken one becomes
 *      U+FFFD, 3 bytes for 1 to 3, and `Buffer#toString('utf8')` strips no BOM), so fewer bytes than the range `[start, size)`
 *      means the read came back short. It catches a file that shrank and then regrew past its first size, which a stat cannot see,
 *      when the cut is above the decode's inflation margin: a cut the decode hides that then regrows past the first size
 *      passes both checks, as on main (fix round 1, F2: closing it needs the file's identity, which no stat or length carries);
 *   2. a second stat: not ok, or a size below the one the read measured, is a cut the decode hides (up to 6 bytes when the
 *      read begins inside a character, 2 more when it ends inside one) or one just after the read. A size at or above it is a file that held or grew, and the
 *      answer is built as before: growth never makes a read unmeasured. */
async function decodedBacklog(io: FleetIO, file: string, start: number, size: number, lastN: number): Promise<BacklogRead | 'shrank'> {
  const res = await io.readFileFromMeasured(file, start);
  if (!res.ok) return unreadBacklog(res.reason === 'absent', size);
  if (Buffer.byteLength(res.data) < res.size - start) return 'shrank';
  const now = await io.statMeasured(file);
  if (!now.ok || now.size < res.size) return 'shrank';
  const lastNl = res.data.lastIndexOf('\n');
  let body = lastNl >= 0 ? res.data.slice(0, lastNl + 1) : '';
  let cut: string | undefined;
  if (start > 0) {
    const nl = res.data.indexOf('\n');
    cut = nl >= 0 ? res.data.slice(0, nl) : res.data;
    body = nl >= 0 ? body.slice(nl + 1) : '';
  }
  const lines = body.split('\n').filter((l) => l.trim() !== '');
  const helpers = lines.flatMap(helperFactsOf);
  return {
    events: lines.flatMap(parseTranscriptLine).slice(-lastN), offset: recordsEndOf(res.data, start, res.size), missing: false,
    measured: true, ...(helpers.length > 0 ? { helpers } : {}), scanEnd: start, ...(cut !== undefined ? { cut } : {}),
  };
}

/** The replacement character a UTF-8 decode puts where bytes did not form a character, spelled by its code point. */
const U_FFFD = String.fromCharCode(0xfffd);

/** The byte offset just past the last newline of a DECODED read `text` of the bytes `[start, size)`, so the decoded
 *  fallback holds its offset where the byte path does (`frameBacklog`). Pure: no new read, the answer is worked out of the
 *  text. The one wrinkle is that decoding is not length-preserving at a broken edge: a read that begins inside a multi-byte
 *  character decodes each lone continuation byte to one U+FFFD (3 bytes for 1), and one that ends inside a character
 *  decodes the cut to one U+FFFD (3 bytes for 1 to 3). So the count is taken from the end that is faithful:
 *   - `fromHead`, `start` plus the bytes of the text through its last newline: exact unless the text begins with U+FFFD
 *     (a `start` of 0 always begins on a character boundary);
 *   - `fromEnd`, `size` less the bytes of the text after its last newline: exact unless the text ends with U+FFFD, and
 *     exact only when the read covered the whole range `[start, size)`: a file cut during the read comes back short and this
 *     count would over-count by the missing bytes, which `decodedBacklog` refuses above the decode's inflation margin (D-9860:
 *     its data is checked against its size, and the size against a second stat, and the window is read again).
 *  With both edges broken it is the smaller of the two, which is `fromEnd` (a decode never makes text shorter in bytes): it
 *  under-reports by at most two bytes, landing before the newline on the end of a JSON record (its closing `}`), a
 *  fragment that parses to nothing (D-9799). An over-report would skip a record; only `fromHead` can make one, and only
 *  when the file holds invalid UTF-8 inside the read, which a transcript writer does not write; `fromHead` is clamped at
 *  `size`, so a file that ends in a newline never answers an offset past its end. A
 *  read with no newline lies wholly inside one record when it begins past 0 (its offset stays `size`, as `frameBacklog`
 *  answers it) and frames nothing when it begins at 0 (offset 0). */
function recordsEndOf(text: string, start: number, size: number): number {
  const lastNl = text.lastIndexOf('\n');
  if (lastNl < 0) return start > 0 ? size : 0;
  const fromHead = Math.min(size, start + Buffer.byteLength(text.slice(0, lastNl + 1)));
  const fromEnd = size - Buffer.byteLength(text.slice(lastNl + 1));
  if (start === 0 || !text.startsWith(U_FFFD)) return fromHead;
  // With both edges broken the head count can only over-count and the end count can only under-count, so the smaller is
  // always `fromEnd` when size and data agree; the `Math.min` states the rule and keeps a disagreeing pair from over-reporting.
  return text.endsWith(U_FFFD) ? Math.min(fromHead, fromEnd) : fromEnd;
}

/** The window's bytes framed into whole records (THE SEAM, above), and what an older page may bind to. */
function frameBacklog(bytes: Uint8Array, ident: string | null, start: number, size: number, lastN: number): BacklogRead {
  // A non-zero start almost certainly lands mid-line — drop the partial head so
  // we never hand half a JSON object to the parser (the start scan parses it, joined to its head).
  let head = 0;
  let cut: string | undefined;
  if (start > 0) {
    const nl = bytes.indexOf(0x0a);
    head = nl >= 0 ? nl + 1 : bytes.length;
    cut = decoder.decode(bytes.subarray(0, nl >= 0 ? nl : bytes.length));
  }
  const last = bytes.lastIndexOf(0x0a);
  /** Whole records are [head, recordsEnd): everything after the window's last newline is unterminated. */
  const recordsEnd = last + 1 >= head ? last + 1 : head;
  const offset = start > 0 && last < 0 ? size : start + recordsEnd;

  const records: { at: number; line: string; events: ChatEvent[] }[] = [];
  for (let from = head; from < recordsEnd;) {
    const nl = bytes.indexOf(0x0a, from);
    const line = decoder.decode(bytes.subarray(from, nl));
    if (line.trim() !== '') records.push({ at: from, line, events: parseTranscriptLine(line) });
    from = nl + 1;
  }
  const helpers = records.flatMap((r) => helperFactsOf(r.line));

  // The seam: walk back from the newest record until `lastN` events are covered; that record is emitted whole.
  let k = records.length;
  let count = 0;
  while (k > 0 && count < lastN) { k -= 1; count += records[k]!.events.length; }
  const covered = count >= lastN ? records.slice(k) : records;
  const events = covered.flatMap((r) => r.events);
  // The anchor: the oldest covered record's start, or, when the window's whole records hold fewer than `lastN` events,
  // the first whole record's start (`head`). No whole record (the window lies inside one record): no anchor.
  const anchorAt = count >= lastN && covered.length > 0 ? covered[0]!.at : head;
  const older = typeof ident === 'string' && anchorAt < recordsEnd
    ? (() => {
      const len = Math.min(WITNESS_MAX_BYTES, recordsEnd - anchorAt);
      const sha256 = createHash('sha256').update(bytes.subarray(anchorAt, anchorAt + len)).digest('hex');
      return { ident, anchor: start + anchorAt, witness: { len, sha256 } };
    })()
    : undefined;
  return {
    events, offset, missing: false, measured: true, ...(helpers.length > 0 ? { helpers } : {}),
    scanEnd: start, ...(cut !== undefined ? { cut } : {}), ...(older !== undefined ? { older } : {}),
  };
}

const NL = 0x0a;

/**
 * Tails a transcript JSONL file from a byte offset.
 * Events: ('events', ChatEvent[], wholeLinesEnd) on appended complete lines;
 * ('helpers', HelperFact[]) on appended complete lines that carry an Agent launch result or a task notification, the
 * tailer's second output for the Helpers section (session helpers H1b, D-8862), emitted before that chunk's events;
 * ('rotated') then self-stop when the file shrinks (truncation/rotation).
 * Mechanics: delegates the raw byte-level watch to `io.tailFile`; this class
 * owns line-framing (partial trailing lines held in a carry buffer until the
 * closing newline arrives) and offset bookkeeping for its own public API.
 *
 * Two byte positions in the file, both counted in BYTES, never in characters:
 *   - `receivedEnd` — just past the last byte the tailer has RECEIVED, the bytes held in `carry` included. It starts at
 *     the `fromOffset` the caller gave and grows by every chunk's byte length.
 *   - `wholeLinesEnd` — the end of the last whole line (just past its newline): `receivedEnd` less the bytes still held in
 *     `carry`. This is the offset an `events` frame reports, so a client that resumes there receives the held line whole.
 */
export class TranscriptTailer extends EventEmitter {
  private receivedEnd: number;
  private carry: Buffer = Buffer.alloc(0);
  private stopped = false;
  private closeFn: (() => void) | null = null;

  constructor(
    private readonly io: FleetIO,
    private readonly file: string,
    fromOffset: number,
  ) {
    super();
    this.receivedEnd = fromOffset;
  }

  override emit(event: 'events', events: ChatEvent[], wholeLinesEnd: number): boolean;
  override emit(event: 'helpers', facts: HelperFact[]): boolean;
  override emit(event: 'rotated'): boolean;
  override emit(event: string, ...args: unknown[]): boolean {
    return super.emit(event, ...args);
  }

  override on(event: 'events', listener: (events: ChatEvent[], wholeLinesEnd: number) => void): this;
  override on(event: 'helpers', listener: (facts: HelperFact[]) => void): this;
  override on(event: 'rotated', listener: () => void): this;
  override on(event: string, listener: (...args: any[]) => void): this {
    return super.on(event, listener);
  }

  override once(event: 'events', listener: (events: ChatEvent[], wholeLinesEnd: number) => void): this;
  override once(event: 'helpers', listener: (facts: HelperFact[]) => void): this;
  override once(event: 'rotated', listener: () => void): this;
  override once(event: string, listener: (...args: any[]) => void): this {
    return super.once(event, listener);
  }

  override off(event: 'events', listener: (events: ChatEvent[], wholeLinesEnd: number) => void): this;
  override off(event: 'helpers', listener: (facts: HelperFact[]) => void): this;
  override off(event: 'rotated', listener: () => void): this;
  override off(event: string, listener: (...args: any[]) => void): this {
    return super.off(event, listener);
  }

  start(): void {
    if (this.stopped) return;
    void this.io
      .tailFile(this.file, this.receivedEnd, (chunk) => this.onChunk(chunk), (size) => this.onReset(size))
      .then((close) => {
        if (this.stopped) close();
        else this.closeFn = close;
      });
  }

  stop(): void {
    this.stopped = true;
    this.closeFn?.();
    this.closeFn = null;
  }

  private onChunk(chunk: Buffer): void {
    if (this.stopped) return;
    this.receivedEnd += chunk.byteLength;
    const buf = this.carry.byteLength > 0 ? Buffer.concat([this.carry, chunk]) : chunk;
    const nl = buf.lastIndexOf(NL);
    if (nl === -1) {
      this.carry = buf;
      return;
    }
    this.carry = Buffer.from(buf.subarray(nl + 1));
    const lines = buf
      .subarray(0, nl)
      .toString('utf8')
      .split('\n')
      .filter((l) => l.trim() !== '');
    const helpers = lines.flatMap(helperFactsOf);
    if (helpers.length > 0) this.emit('helpers', helpers);
    const events = lines.flatMap(parseTranscriptLine);
    // The offset a client resumes at is the end of the last whole line, never inside the line held in the carry, so a
    // resume delivers that line whole (review 3643 A2; the backlog's offset keeps the same rule, wave 171).
    const wholeLinesEnd = this.receivedEnd - this.carry.byteLength;
    if (events.length > 0) this.emit('events', events, wholeLinesEnd);
  }

  private onReset(_size: number): void {
    if (this.stopped) return;
    this.emit('rotated');
    this.stop();
  }
}
