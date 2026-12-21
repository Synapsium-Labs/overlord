// The backlog's seam (desktop polish wave 171): where the backlog's window of events begins and ends, in BYTES. Every
// fixture is synthetic and written to its own temp file.
import { appendFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readBacklog, TranscriptTailer } from '../src/transcript/tail.js';
import { parseTranscriptLine } from '../src/transcript/parse.js';
import { localIO, type FleetIO } from '../src/io.js';
import { READ_FROM_MAX_BYTES } from '../../shared/agent-protocol.js';
import type { ChatEvent } from '../../shared/api.js';
import { mkTmp } from './tmpHelpers.js';

const tmpFile = (): string => path.join(mkTmp('ccrc-seam-'), 'transcript.jsonl');

const userLine = (uuid: string, text: string): string =>
  `${JSON.stringify({ uuid, parentUuid: null, isSidechain: false, timestamp: '2026-11-24T10:00:00.000Z', type: 'user', message: { role: 'user', content: text } })}\n`;

/** One assistant record of `n` tool calls: `n` events (one per call, named `<uuid> call <i>`), all with the record's uuid. */
const multiLine = (uuid: string, n: number): string =>
  `${JSON.stringify({
    uuid, parentUuid: null, isSidechain: false, timestamp: '2026-11-24T10:00:00.000Z', type: 'assistant',
    message: { role: 'assistant', content: Array.from({ length: n }, (_, i) => ({ type: 'tool_use', id: `t${i}`, name: `${uuid} call ${i}`, input: {} })) },
  })}\n`;

/** One user record that carries an Agent launch result, the shape `helperFactsOf` reads as a helper fact (id `agentId`). */
const launchLine = (agentId: string): string => `${JSON.stringify({
  uuid: `l-${agentId}`, parentUuid: null, isSidechain: false, timestamp: '2026-11-24T10:00:00.000Z', type: 'user',
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_01', content: 'launched' }] },
  toolUseResult: { isAsync: true, status: 'async_launched', agentId, description: 'd', resolvedModel: 'model-a', prompt: 'p' },
})}\n`;

const textOf = (e: ChatEvent): string =>
  e.kind === 'tool_use' ? e.name : 'text' in e && typeof e.text === 'string' ? e.text : `${e.kind}`;

describe('the backlog seam: fixtures', () => {
  it('a multi-event record parses to one event per tool call', () => {
    expect(parseTranscriptLine(multiLine('m1', 3).trimEnd()).map(textOf)).toEqual(['m1 call 0', 'm1 call 1', 'm1 call 2']);
  });
});

describe('the backlog seam: a record start', () => {
  it('a multi-event record at the boundary is emitted whole: the backlog exceeds lastN by the rest of that record', async () => {
    const file = tmpFile();
    const one = userLine('u1', 'one');
    writeFileSync(file, one + multiLine('m1', 3) + userLine('u2', 'two'));
    const b = await readBacklog(localIO, file, 3);
    expect(b.events.map(textOf)).toEqual(['m1 call 0', 'm1 call 1', 'm1 call 2', 'two']);
    expect(b.offset).toBe(statSync(file).size);
  });

  it('a record boundary exactly at lastN adds nothing', async () => {
    const file = tmpFile();
    writeFileSync(file, userLine('u1', 'one') + multiLine('m1', 2) + userLine('u2', 'two'));
    const b = await readBacklog(localIO, file, 3);
    expect(b.events.map(textOf)).toEqual(['m1 call 0', 'm1 call 1', 'two']);
  });

  it('an unterminated last line is not a record: not parsed, and the offset is held at the end of the last whole record', async () => {
    const file = tmpFile();
    const whole = userLine('u1', 'one');
    writeFileSync(file, whole + userLine('u2', 'two').trimEnd());
    const b = await readBacklog(localIO, file, 50);
    expect(b.events.map(textOf)).toEqual(['one']);
    expect(b.offset).toBe(Buffer.byteLength(whole));
  });

  // The pinned behaviour of this case changed (the plan rules it): a short read used to answer an unreadable backlog; it now
  // falls back to main's decoded read exactly as an unreadable byte read does, so the file's content still shows.
  it('a window read that succeeds with fewer bytes than it asked for falls back to main\'s read, never a short window', async () => {
    const file = tmpFile();
    writeFileSync(file, userLine('u1', 'one') + userLine('u2', 'two'));
    const size = statSync(file).size;
    const io = { ...localIO, readFileFromBytesMeasured: async (p: string, o: number, n: number) => {
      const r = await localIO.readFileFromBytesMeasured(p, o, n);
      return r.ok ? { ...r, bytes: r.bytes.slice(1) } : r;
    } };
    const b = await readBacklog(io, file, 50);
    expect(b.events.map(textOf)).toEqual(['one', 'two']);
    expect(b).toEqual({ events: b.events, offset: size, missing: false, measured: true, scanEnd: 0 });
  });

  it('a file that is one unterminated line answers no event at offset 0', async () => {
    const file = tmpFile();
    writeFileSync(file, userLine('u1', 'one').trimEnd());
    const b = await readBacklog(localIO, file, 50);
    expect(b.events).toEqual([]);
    expect(b.offset).toBe(0);
  });

  it('multibyte text across a read boundary decodes whole', async () => {
    const file = tmpFile();
    // A padding record that puts a 4-byte character's first byte one byte before the 256 KiB mark.
    const head = userLine('pad', 'p');
    const word = '\u{1F600}';
    const before = `${JSON.stringify({ uuid: 'mb', parentUuid: null, isSidechain: false, timestamp: '2026-11-24T10:00:00.000Z', type: 'user', message: { role: 'user', content: '' } })}`;
    const prefixLen = Buffer.byteLength(head) + Buffer.byteLength(before.slice(0, before.indexOf('"content":"') + '"content":"'.length));
    const fill = 'x'.repeat(READ_FROM_MAX_BYTES - 1 - prefixLen);
    const text = `${fill}${word}tail`;
    writeFileSync(file, head + userLine('mb', text));
    appendFileSync(file, userLine('u3', 'three'));
    expect(Buffer.from(head + userLine('mb', text)).indexOf(Buffer.from(word))).toBe(READ_FROM_MAX_BYTES - 1);
    const b = await readBacklog(localIO, file, 50);
    expect(b.events.map(textOf)).toEqual(['p', text, 'three']);
  });
});

// The decoded fallback (a byte read the adapter could not answer: an older agent, or a short read) frames records the way the
// byte path does: a record is a line that ends in a newline the read returned, and the offset is held at the end of the last
// whole one. These cases reach it with a byte reader that answers `unreadable`, as an older agent's does.
const decodedIO: FleetIO = { ...localIO, readFileFromBytesMeasured: async () => ({ ok: false, reason: 'unreadable' }) };

/** The next `events` frame of a tailer, or a rejection after `timeoutMs`. */
const onceEvents = (t: TranscriptTailer, timeoutMs = 3000): Promise<{ events: ChatEvent[]; offset: number }> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout waiting for events')), timeoutMs);
    t.once('events', (events, offset) => { clearTimeout(timer); resolve({ events, offset }); });
  });

/** Start a tailer at `offset` over the real adapter, read the first frame it delivers, and stop it. */
async function firstFrameFrom(file: string, offset: number): Promise<{ events: ChatEvent[]; offset: number }> {
  const t = new TranscriptTailer(localIO, file, offset);
  const frame = onceEvents(t);
  t.start();
  try { return await frame; } finally { t.stop(); }
}

describe('the backlog seam: the decoded fallback holds the offset at the end of the last whole line', () => {
  it('a writer mid-append: the offset is the end of the last whole line, the fragment gives no event, and a tailer there delivers the record whole', async () => {
    const file = tmpFile();
    const whole = userLine('u1', 'one') + userLine('u2', 'two');
    const record = userLine('u3', 'three');
    writeFileSync(file, whole + record.slice(0, 30));
    const b = await readBacklog(decodedIO, file, 50);
    expect(b.events.map(textOf)).toEqual(['one', 'two']);
    expect(b.offset).toBe(Buffer.byteLength(whole));
    expect(b.measured).toBe(true);
    appendFileSync(file, record.slice(30));
    const frame = await firstFrameFrom(file, b.offset);
    expect(frame.events.map(textOf)).toEqual(['three']);
    expect(frame.offset).toBe(statSync(file).size);
  });

  it('a last line that is complete JSON lacking only its newline is not parsed, and is delivered once, when the newline lands', async () => {
    const file = tmpFile();
    const whole = userLine('u1', 'one');
    writeFileSync(file, whole + userLine('u2', 'two').trimEnd());
    const b = await readBacklog(decodedIO, file, 50);
    expect(b.events.map(textOf)).toEqual(['one']);
    expect(b.offset).toBe(Buffer.byteLength(whole));
    appendFileSync(file, '\n');
    const frame = await firstFrameFrom(file, b.offset);
    expect(frame.events.map(textOf)).toEqual(['two']);
  });

  it.each([
    ['a 3-byte CJK character cut one byte in', '日本語'],
    ['a 4-byte emoji cut one byte in', '\u{1F600}\u{1F600}'],
  ] as const)('the fragment ends partway through a multi-byte character (%s): the offset is still the exact end of the last whole line', async (_name, word) => {
    const file = tmpFile();
    const whole = userLine('u1', 'one');
    const record = Buffer.from(userLine('u2', word));
    const cutAt = record.indexOf(Buffer.from(word)) + 1;
    writeFileSync(file, Buffer.concat([Buffer.from(whole), record.subarray(0, cutAt)]));
    const b = await readBacklog(decodedIO, file, 50);
    expect(b.events.map(textOf)).toEqual(['one']);
    expect(b.offset).toBe(Buffer.byteLength(whole));
    appendFileSync(file, record.subarray(cutAt));
    const frame = await firstFrameFrom(file, b.offset);
    expect(frame.events.map(textOf)).toEqual([word]);
  });

  /** A file of `window` bytes plus, whose last window starts one byte into a 3-byte character (its two continuation bytes
   *  are the window's first two bytes): a filler record whose character straddles the window start, then `whole` (complete
   *  lines) and `fragment` (an unterminated last line, as bytes). */
  function straddlingFile(whole: string, fragment: Buffer): { file: string; size: number; wholeEnd: number } {
    const window = 4 * READ_FROM_MAX_BYTES;
    const tail = Buffer.concat([Buffer.from(whole), fragment]);
    const suffix = '"}}\n';
    // The lead byte of the character sits at (size - window - 1): len(filler after the character) + len(tail) = window - 2.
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

  it('a read that begins mid-character with a whole-ASCII tail: the offset is exact (counted from the end)', async () => {
    const whole = userLine('u1', 'one') + userLine('u2', 'two');
    const fragment = Buffer.from(userLine('u3', 'three').slice(0, 30));
    const { file, wholeEnd } = straddlingFile(whole, fragment);
    const b = await readBacklog(decodedIO, file, 50);
    expect(b.events.map(textOf)).toEqual(['one', 'two']);
    expect(b.cut?.startsWith(String.fromCharCode(0xfffd, 0xfffd))).toBe(true);
    expect(b.offset).toBe(wholeEnd);
  });

  it('both edges broken: the offset is the smaller of the two counts, at most 2 bytes before the true end and never after it', async () => {
    const whole = userLine('u1', 'one');
    const record = Buffer.from(userLine('u2', '日本語'));
    const fragment = record.subarray(0, record.indexOf(Buffer.from('日')) + 1);
    const { file, wholeEnd } = straddlingFile(whole, fragment);
    const b = await readBacklog(decodedIO, file, 50);
    expect(b.events.map(textOf)).toEqual(['one']);
    // Counted from the head, the two lone continuation bytes decode to two U+FFFD (6 bytes for 2): 4 too many. Counted from
    // the end, the one lead byte of the cut character decodes to one U+FFFD (3 bytes for 1): 2 too few. The rule takes the
    // smaller, so the offset lands 2 bytes before the true end, on `}\n`, a fragment that parses to nothing.
    expect(b.offset).toBe(wholeEnd - 2);
    // A tailer started there reads `}` and the newline (a fragment that parses to nothing), then the record whole.
    appendFileSync(file, record.subarray(fragment.length));
    appendFileSync(file, userLine('u3', 'three'));
    const frame = await firstFrameFrom(file, b.offset);
    expect(frame.events.map(textOf)).toEqual(['日本語', 'three']);
    expect(frame.offset).toBe(statSync(file).size);
  });

  it('a read that begins on a character boundary but ends inside a multi-byte character: the offset is the exact end of the last whole line', async () => {
    const whole = userLine('u1', 'one') + userLine('u2', 'two');
    const record = Buffer.from(userLine('u3', '日本語'));
    const fragment = record.subarray(0, record.indexOf(Buffer.from('日')) + 1);
    // A filler record of ASCII, longer than the window, so the window starts inside it on a character boundary.
    const head = Buffer.from(userLine('big', 'x'.repeat(4 * READ_FROM_MAX_BYTES + 100)));
    const file = tmpFile();
    writeFileSync(file, Buffer.concat([head, Buffer.from(whole), fragment]));
    const size = statSync(file).size;
    const b = await readBacklog(decodedIO, file, 50);
    expect(b.cut?.startsWith(String.fromCharCode(0xfffd))).toBe(false);
    expect(b.events.map(textOf)).toEqual(['one', 'two']);
    // The cut character decodes to one U+FFFD (3 bytes for 1), so the count from the end alone is 2 short: only the head
    // count is exact here, and it is the one taken because the head is clean.
    expect(b.offset).toBe(size - fragment.length);
    appendFileSync(file, record.subarray(fragment.length));
    const frame = await firstFrameFrom(file, b.offset);
    expect(frame.events.map(textOf)).toEqual(['日本語']);
  });

  it('an unterminated last line that carries a helper fact gives no helper fact, as it gives no event: only the whole lines do', async () => {
    const file = tmpFile();
    const whole = userLine('u1', 'one') + launchLine('a1');
    writeFileSync(file, whole + launchLine('a2').trimEnd());
    const b = await readBacklog(decodedIO, file, 50);
    // The launch result's tool result is one event of its own: the unterminated second launch gives neither it nor its fact.
    expect(b.events.map(textOf)).toEqual(['one', 'launched']);
    expect(b.helpers?.map((f) => f.id)).toEqual(['a1']);
    expect(b.offset).toBe(Buffer.byteLength(whole));
  });

  it('no newline at all after a non-zero start: the read lies inside one record and the offset stays the size', async () => {
    const file = tmpFile();
    writeFileSync(file, userLine('big', 'z'.repeat(4 * READ_FROM_MAX_BYTES + 100)).trimEnd());
    const size = statSync(file).size;
    const b = await readBacklog(decodedIO, file, 50);
    expect(b.events).toEqual([]);
    expect(b.offset).toBe(size);
  });

  it('a file that is one unterminated line, read decoded, answers no event at offset 0', async () => {
    const file = tmpFile();
    writeFileSync(file, userLine('u1', 'one').trimEnd());
    const b = await readBacklog(decodedIO, file, 50);
    expect(b.events).toEqual([]);
    expect(b.offset).toBe(0);
  });

  it('characterization: a file that ends in a newline answers its size, as main\'s read did', async () => {
    const file = tmpFile();
    writeFileSync(file, userLine('u1', 'one') + userLine('u2', 'two'));
    const b = await readBacklog(decodedIO, file, 50);
    expect(b.events.map(textOf)).toEqual(['one', 'two']);
    expect(b.offset).toBe(statSync(file).size);
  });

  it('a file that ends in a newline with a lone invalid byte inside an earlier line still answers its size, never a larger offset', async () => {
    const file = tmpFile();
    const first = Buffer.from(userLine('u1', 'aXb'));
    first[first.indexOf(0x58)] = 0xff;
    writeFileSync(file, Buffer.concat([first, Buffer.from(userLine('u2', 'two'))]));
    const size = statSync(file).size;
    const b = await readBacklog(decodedIO, file, 50);
    expect(b.events.map(textOf)).toEqual(['a\u{fffd}b', 'two']);
    // The invalid byte decodes to a 3-byte U+FFFD, so the count from the head is 2 bytes too large: past the end of the file.
    expect(b.offset).toBe(size);
  });
});
