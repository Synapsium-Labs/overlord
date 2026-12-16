// Desktop polish wave 260, item 1 (D-9861, a fix to D-9799): the start scan completes the line its seam cuts. A resumed stream's
// seam is the client's offset, which can fall inside a line (the backlog's decoded fallback counts a cut character short, so the
// offset can land a byte or two before the true end of the last whole record). The scan used to drop the head of that line, and
// the tailer, which starts at the same offset, reads only its tail, so the last record's helper fact was found by neither. The
// scan now reads forward once, from the seam to the line's newline, and parses the line whole. Every fixture is synthetic and
// written to its own temp file; the byte reader is the real one, wrapped to log (and to fail) the forward reads.
import { appendFileSync, readFileSync, statSync, truncateSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readBacklog, TranscriptTailer } from '../src/transcript/tail.js';
import { localIO, type FleetIO } from '../src/io.js';
import { HelperStartScan } from '../src/workflows/helperScan.js';
import type { HelperFact } from '../src/transcript/parse.js';
import { READ_FROM_MAX_BYTES } from '../../shared/agent-protocol.js';
import type { ChatEvent } from '../../shared/api.js';
import { mkTmp } from './tmpHelpers.js';

const NOW = Date.parse('2026-11-24T10:00:00.000Z');
const tmpFile = (): string => path.join(mkTmp('ccrc-resume-size-'), 'transcript.jsonl');

const userLine = (uuid: string, text: string): string =>
  `${JSON.stringify({ uuid, parentUuid: null, isSidechain: false, timestamp: '2026-11-24T10:00:00.000Z', type: 'user', message: { role: 'user', content: text } })}\n`;

/** One user record that carries an Agent launch result, the shape `helperFactsOf` reads as a helper fact (id `agentId`). */
const launchLine = (agentId: string, pad = 0): string => `${JSON.stringify({
  uuid: `l-${agentId}`, parentUuid: null, isSidechain: false, timestamp: '2026-11-24T10:00:00.000Z', type: 'user',
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_01', content: `launched${'p'.repeat(pad)}` }] },
  toolUseResult: { isAsync: true, status: 'async_launched', agentId, description: 'd', resolvedModel: 'model-a', prompt: 'p' },
})}\n`;

/** One task notification for `id`, with `summary`. */
const noticeLine = (id: string, summary: string): string => `${JSON.stringify({
  type: 'user', uuid: `n-${id}`, timestamp: '2026-11-24T10:00:00.000Z', origin: { kind: 'task-notification' },
  message: { role: 'user', content: `<task-notification>\n<task-id>${id}</task-id>\n<status>completed</status>\n<summary>${summary}</summary>\n<result>the report</result>\n</task-notification>` },
})}\n`;

// A byte reader the adapter could not answer, as an older agent's: the backlog falls back to its decoded read.
const decodedIO: FleetIO = { ...localIO, readFileFromBytesMeasured: async () => ({ ok: false, reason: 'unreadable' }) };

/** `localIO`, logging each range read at or past `end` (a forward read from the seam), and answering those `unreadable` or by
 *  throwing when told to. The reads below `end` always pass through. */
interface Recording extends FleetIO { end: number; forward: Array<{ offset: number; max: number }>; mode: 'pass' | 'unreadable' | 'throw' }
const recording = (end: number, mode: Recording['mode'] = 'pass'): Recording => {
  const io: Recording = {
    ...localIO,
    end,
    forward: [],
    mode,
    readFileFromBytesMeasured: async (p, o, m, ...rest) => {
      if (o >= io.end) {
        io.forward.push({ offset: o, max: m });
        if (io.mode === 'throw') throw new Error('the link dropped the forward read');
        if (io.mode === 'unreadable') return { ok: false, reason: 'unreadable' };
      }
      return localIO.readFileFromBytesMeasured(p, o, m, ...rest);
    },
  };
  return io;
};

/** Drive the start scan from the seam `end` (no cut: a resumed stream's) to its stop, on the pump itself, and hand over what
 *  it found. */
async function scanIds(io: FleetIO, file: string, end: number): Promise<{ ids: string[]; facts: HelperFact[]; scan: HelperStartScan }> {
  const scan = new HelperStartScan(io, file);
  const facts: HelperFact[] = [];
  const pumpDone = (): Promise<void> => (scan as unknown as { pumpDone: Promise<void> }).pumpDone;
  let readings = 0;
  do {
    facts.push(...scan.step({ scan: { file, end }, roster: { kind: 'unusable', why: { why: 'absent' } }, now: NOW }));
    readings++;
    await pumpDone();
  } while (readings < 50 && !scan.done);
  facts.push(...scan.step({ scan: { file, end }, roster: { kind: 'unusable', why: { why: 'absent' } }, now: NOW }));
  return { ids: facts.map((f) => f.id), facts, scan };
}

/** A file whose backlog window (the last 4 reads) starts one byte into a 3-byte character: a filler record whose character
 *  straddles the window start, then `whole` (complete lines) and `fragment` (an unterminated last line, as bytes). */
function straddlingFile(whole: string, fragment: Buffer): { file: string; size: number; wholeEnd: number } {
  const window = 4 * READ_FROM_MAX_BYTES;
  const tail = Buffer.concat([Buffer.from(whole), fragment]);
  const suffix = '"}}\n';
  const fill = window - 2 - tail.length - suffix.length;
  const head = userLine('big', `${'x'.repeat(100)}日${'y'.repeat(fill)}`);
  const buf = Buffer.concat([Buffer.from(head), tail]);
  const start = buf.length - window;
  expect(buf[start - 1]).toBe(0xe6);
  expect(buf[start]! & 0xc0).toBe(0x80);
  const file = tmpFile();
  writeFileSync(file, buf);
  return { file, size: buf.length, wholeEnd: buf.length - fragment.length };
}

/** The next `events` frame of a tailer, or a rejection after `timeoutMs`. */
const onceEvents = (t: TranscriptTailer, timeoutMs = 3000): Promise<{ events: ChatEvent[]; offset: number }> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout waiting for events')), timeoutMs);
    t.once('events', (events, offset) => { clearTimeout(timer); resolve({ events, offset }); });
  });

/** `whole` and a record cut one byte into `日`, as the two edges of the decoded fallback meet in it. */
const bothEdges = (): { file: string; wholeEnd: number; record: Buffer; fragmentLen: number } => {
  const whole = userLine('u1', 'one') + launchLine('a1');
  const record = Buffer.from(userLine('u2', '日本語'));
  const fragmentLen = record.indexOf(Buffer.from('日')) + 1;
  const { file, wholeEnd } = straddlingFile(whole, record.subarray(0, fragmentLen));
  return { file, wholeEnd, record, fragmentLen };
};

describe('the start scan completes the line its seam cuts (wave 260 item 1, D-9861)', () => {
  it('the resumed scan at a both-edges decoded offset finds the last record\'s helper fact', async () => {
    const { file, wholeEnd } = bothEdges();
    const b = await readBacklog(decodedIO, file, 50);
    expect(b.offset).toBe(wholeEnd - 2);
    const io = recording(b.offset);
    const { ids } = await scanIds(io, file, b.offset);
    expect(ids).toEqual(['a1']);
    expect(io.forward).toEqual([{ offset: b.offset, max: READ_FROM_MAX_BYTES }]);
  });

  it('a seam one byte short completes with an empty cut', async () => {
    const whole = userLine('u1', 'one') + launchLine('a1');
    const file = tmpFile();
    writeFileSync(file, whole + userLine('u2', 'two').slice(0, 30));
    const wholeEnd = Buffer.byteLength(whole);
    const io = recording(wholeEnd - 1);
    const { ids } = await scanIds(io, file, wholeEnd - 1); // the newline is the forward read's first byte
    expect(ids).toEqual(['a1']);
    expect(io.forward).toHaveLength(1);
  });

  it('the scan from the decoded offset and a tailer from the same offset deliver the helper fact exactly once', async () => {
    const { file, record, fragmentLen } = bothEdges();
    const b = await readBacklog(decodedIO, file, 50);
    const { ids: scanned } = await scanIds(recording(b.offset), file, b.offset);
    appendFileSync(file, record.subarray(fragmentLen));
    const t = new TranscriptTailer(localIO, file, b.offset);
    const tailed: string[] = [];
    t.on('helpers', (facts) => { tailed.push(...facts.map((f) => f.id)); });
    const frame = onceEvents(t);
    t.start();
    try { await frame; } finally { t.stop(); }
    expect(tailed).toEqual([]); // the tailer reads only the rest of the line, which parses to nothing
    expect([...scanned, ...tailed]).toEqual(['a1']);
  });

  it('a seam on a line boundary makes no forward read', async () => {
    const whole = userLine('u1', 'one') + launchLine('a1');
    const file = tmpFile();
    writeFileSync(file, whole + userLine('u2', 'two').slice(0, 30));
    const wholeEnd = Buffer.byteLength(whole);
    const io = recording(wholeEnd);
    const { ids } = await scanIds(io, file, wholeEnd);
    expect(io.forward.length).toBe(0);
    expect(ids).toEqual(['a1']);
  });

  it('a forward read that fails leaves the head dropped and the scan going', async () => {
    const whole = userLine('u1', 'one') + launchLine('a1');
    const file = tmpFile();
    writeFileSync(file, whole);
    const io = recording(Buffer.byteLength(whole) - 2, 'unreadable');
    const { ids, scan } = await scanIds(io, file, io.end);
    expect(io.forward).toHaveLength(1);
    expect(ids).toEqual([]);
    expect(scan.cost.stop).toBe('start');
  });

  it('a forward read that throws is a failed read, and nothing goes unhandled', async () => {
    const whole = userLine('u1', 'one') + launchLine('a1');
    const file = tmpFile();
    writeFileSync(file, whole);
    const unhandled: unknown[] = [];
    const onUnhandled = (e: unknown): void => { unhandled.push(e); };
    process.on('unhandledRejection', onUnhandled);
    try {
      const io = recording(Buffer.byteLength(whole) - 2, 'throw');
      const { ids, scan } = await scanIds(io, file, io.end);
      await new Promise((r) => setImmediate(r)); // a rejection nobody handled is reported after the microtasks drain
      expect(io.forward).toHaveLength(1);
      expect(ids).toEqual([]);
      expect(scan.cost.stop).toBe('start');
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  it('a forward read with no newline in its bound leaves the head dropped', async () => {
    const first = userLine('u1', 'one');
    const big = launchLine('a1', READ_FROM_MAX_BYTES + 1_000);
    const file = tmpFile();
    writeFileSync(file, first + big);
    const end = Buffer.byteLength(first) + 50; // inside the launch record, whose newline is past the forward read's bound
    const io = recording(end);
    const { ids, scan } = await scanIds(io, file, end);
    expect(io.forward).toEqual([{ offset: end, max: READ_FROM_MAX_BYTES }]);
    expect(ids).toEqual([]);
    expect(scan.cost.stop).toBe('start');
  });

  it('a seam inside a character decodes that character once', async () => {
    const first = userLine('u1', 'one');
    const notice = Buffer.from(noticeLine('a1', '日本語 done'));
    const file = tmpFile();
    writeFileSync(file, Buffer.concat([Buffer.from(first), notice]));
    const end = Buffer.byteLength(first) + notice.indexOf(Buffer.from('日')) + 1; // one byte into the 3-byte character
    const io = recording(end);
    const { facts } = await scanIds(io, file, end);
    expect(facts.map((f) => f.summary)).toEqual(['日本語 done']);
    expect(statSync(file).size).toBeGreaterThan(end);
  });
});

// Desktop polish wave 260, item 3 (D-9860): the decoded backlog checks its read against its size. The decoded read answers
// the size it measured beside data that may be shorter (the file was cut during the read), and the offset was worked out
// from that size, so it could stand past the end of the file as it is. Now the data's byte length is checked against the range
// it should cover (decoding never shortens text in bytes), then a second stat against the size the read measured; either
// says `shrank`, and the window is read once more, sharing the split's attempt count.

/** A `decodedIO` whose decoded read measures the size, truncates the file by `shrink` bytes, reads the short data, runs `then`
 *  (an append or an unlink) and answers that data beside the earlier size. On its first call only, unless `always`: later
 *  calls read the file as it stands. `reads` counts the decoded reads. */
function cutOnce(file: string, shrink: number, then?: () => void, always = false): { io: FleetIO; reads: () => number } {
  let reads = 0;
  const io: FleetIO = {
    ...decodedIO,
    readFileFromMeasured: async (p, offset) => {
      reads += 1;
      if (reads > 1 && !always) return localIO.readFileFromMeasured(p, offset);
      const size = statSync(file).size;
      truncateSync(file, size - shrink);
      const short = await localIO.readFileFromMeasured(p, offset);
      then?.();
      return short.ok ? { ok: true, data: short.data, size } : short;
    },
  };
  return { io, reads: () => reads };
}

/** The straddling fixture: two whole records then a 60-byte ASCII unterminated tail, the window starting one byte into `日`. */
const cutFixture = (): { file: string; size: number; wholeEnd: number } =>
  straddlingFile(userLine('u1', 'one') + userLine('u2', 'two'), Buffer.from('z'.repeat(60)));

/** One past the last newline of the file as it stands. */
const trueEndOf = (file: string): number => readFileSync(file).lastIndexOf(10) + 1;

describe('the decoded backlog checks its read against its size (wave 260 item 3, D-9860)', () => {
  it('a cut within the unterminated tail: the offset is the end of the last whole line of the file as it now stands', async () => {
    const { file } = cutFixture();
    const c = cutOnce(file, 10);
    const b = await readBacklog(c.io, file, 50);
    expect(b.offset).toBe(trueEndOf(file));
    expect(b.measured).toBe(true);
    expect(c.reads()).toBe(2);
  });

  it('a cut past the unterminated tail: the offset never passes the size', async () => {
    const { file, wholeEnd } = cutFixture();
    const c = cutOnce(file, 200);
    const b = await readBacklog(c.io, file, 50);
    expect(trueEndOf(file)).toBeLessThan(wholeEnd);
    expect(b.offset).toBe(trueEndOf(file));
    expect(b.offset).toBeLessThanOrEqual(statSync(file).size);
    expect(c.reads()).toBe(2);
  });

  it('a cut the decode hides is caught by the second stat', async () => {
    // The window begins one byte into a 3-byte character: its two lone continuation bytes decode to 6 bytes (4 too many), so a
    // cut of 3 bytes leaves the data longer than its range and only the second stat sees the file is shorter.
    const { file, size } = cutFixture();
    const c = cutOnce(file, 3);
    const b = await readBacklog(c.io, file, 50);
    expect(statSync(file).size).toBe(size - 3);
    expect(b.offset).toBe(trueEndOf(file));
    expect(c.reads()).toBe(2);
  });

  it('a cut then a regrowth past the first size is caught by the data\'s length', async () => {
    const { file, size } = cutFixture();
    const c = cutOnce(file, 200, () => { appendFileSync(file, userLine('u3', 'three') + userLine('u4', 'four') + userLine('u5', 'five')); });
    const b = await readBacklog(c.io, file, 50);
    expect(statSync(file).size).toBeGreaterThan(size);
    expect(b.offset).toBe(statSync(file).size);
    expect(c.reads()).toBe(2);
  });

  it('a file that shrinks under every decoded read ends unmeasured after two', async () => {
    const { file } = cutFixture();
    const c = cutOnce(file, 10, undefined, true);
    const b = await readBacklog(c.io, file, 50);
    expect(b).toMatchObject({ measured: false, missing: false, events: [] });
    expect(b.offset).toBe(statSync(file).size);
    expect(c.reads()).toBe(2);
  });

  it('a split then a shrink ends unmeasured', async () => {
    const { file } = cutFixture();
    const c = cutOnce(file, 10);
    // The first window's byte reads carry two different tokens (a split); the second window's answer `unreadable` (decoded).
    let calls = 0;
    const io: FleetIO = {
      ...c.io,
      readFileFromBytesMeasured: async (p, at, n) => {
        const call = calls;
        calls += 1;
        if (call >= 4) return { ok: false, reason: 'unreadable' };
        const r = await localIO.readFileFromBytesMeasured(p, at, n);
        return r.ok ? { ...r, ident: call % 2 === 0 ? 'a'.repeat(64) : 'b'.repeat(64) } : r;
      },
    };
    const b = await readBacklog(io, file, 50);
    expect(calls).toBe(4 + 4);
    expect(c.reads()).toBe(1);
    expect(b.measured).toBe(false);
    expect(b.offset).toBe(statSync(file).size);
  });

  it('(fix round 1, F6) a shrink then a split ends unmeasured', async () => {
    const { file } = cutFixture();
    const c = cutOnce(file, 10);
    // The first window's byte reads answer `unreadable` (decoded, which shrinks); the second window's carry two different
    // tokens (a split), and a third attempt would read a window again.
    let calls = 0;
    const io: FleetIO = {
      ...c.io,
      readFileFromBytesMeasured: async (p, at, n) => {
        const call = calls;
        calls += 1;
        if (call < 4) return { ok: false, reason: 'unreadable' };
        const r = await localIO.readFileFromBytesMeasured(p, at, n);
        return r.ok ? { ...r, ident: call % 2 === 0 ? 'a'.repeat(64) : 'b'.repeat(64) } : r;
      },
    };
    const b = await readBacklog(io, file, 50);
    expect(calls).toBe(4 + 4);
    expect(c.reads()).toBe(1);
    expect(b.measured).toBe(false);
    expect(b.missing).toBe(false);
    expect(b.offset).toBe(statSync(file).size);
  });

  it('a file unlinked before the re-measure is missing and measured', async () => {
    const { file } = cutFixture();
    const c = cutOnce(file, 0, () => { unlinkSync(file); });
    const b = await readBacklog(c.io, file, 50);
    expect(b).toMatchObject({ missing: true, measured: true });
  });

  it('a file that grew during the read answers the read\'s backlog, measured', async () => {
    const { file, wholeEnd } = cutFixture();
    const c = cutOnce(file, 0, () => { appendFileSync(file, userLine('u3', 'three')); });
    const b = await readBacklog(c.io, file, 50);
    expect(b.offset).toBe(wholeEnd);
    expect(b.measured).toBe(true);
    expect(c.reads()).toBe(1);
  });
});
