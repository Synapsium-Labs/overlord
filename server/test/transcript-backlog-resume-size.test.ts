// Desktop polish wave 260, item 1 (D-9861, a fix to D-9799): the start scan completes the line its seam cuts. A resumed stream's
// seam is the client's offset, which can fall inside a line (the backlog's decoded fallback counts a cut character short, so the
// offset can land a byte or two before the true end of the last whole record). The scan used to drop the head of that line, and
// the tailer, which starts at the same offset, reads only its tail, so the last record's helper fact was found by neither. The
// scan now reads forward once, from the seam to the line's newline, and parses the line whole. Every fixture is synthetic and
// written to its own temp file; the byte reader is the real one, wrapped to log (and to fail) the forward reads.
import { appendFileSync, statSync, writeFileSync } from 'node:fs';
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

  it('the resumed tailer from that offset delivers no helper fact once the record lands', async () => {
    const { file, record, fragmentLen } = bothEdges();
    const b = await readBacklog(decodedIO, file, 50);
    appendFileSync(file, record.subarray(fragmentLen));
    const t = new TranscriptTailer(localIO, file, b.offset);
    const helpersSeen: string[] = [];
    t.on('helpers', (facts) => { helpersSeen.push(...facts.map((f) => f.id)); });
    const frame = onceEvents(t);
    t.start();
    try { await frame; } finally { t.stop(); }
    expect(helpersSeen).toEqual([]);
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
