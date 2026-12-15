// The server's byte reader asks the agent for the bytes ONCE: `bytesOnly` beside `maxBytes`. It still reads `dataB64`
// alone, so an older agent that answers `data` beside it (and ignores the flag) reads exactly as before.
import { describe, expect, it } from 'vitest';
import { createIo } from '../src/remote/io.js';

const HEX64 = 'c'.repeat(64);

/** A fake link: records each request frame and answers what `answer` says. No socket. */
function fakeLink(answer: unknown): { io: ReturnType<typeof createIo>; frames: Array<Record<string, unknown>> } {
  const frames: Array<Record<string, unknown>> = [];
  const client = {
    state: { agentOps: [] as string[] },
    request: async (req: Record<string, unknown>) => { frames.push(req); return answer; },
  };
  return { io: createIo(client as never), frames };
}

const BYTES = new Uint8Array([0x68, 0x69, 0xff, 0xe2, 0x82]); // "hi", a non-UTF-8 byte, a split euro sign
const B64 = Buffer.from(BYTES).toString('base64');

describe('readFileFromBytesMeasured asks for bytes only', () => {
  it('the request frame carries maxBytes and bytesOnly: true', async () => {
    const { io, frames } = fakeLink({ dataB64: B64, size: 5 });
    await io.readFileFromBytesMeasured('/x/y.log', 0, 5);
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({ t: 'req', op: 'readFrom', path: '/x/y.log', offset: 0, maxBytes: 5, bytesOnly: true });
  });

  it('an older agent answering `data` and `dataB64` still reads as the bytes', async () => {
    const { io } = fakeLink({ data: Buffer.from(BYTES).toString('utf8'), dataB64: B64, size: 5 });
    expect(await io.readFileFromBytesMeasured('/x/y.log', 0, 5)).toEqual({ ok: true, bytes: BYTES, size: 5 });
  });

  it('a bytes-only answer reads as the bytes, and keeps `ident` when it is 64 lowercase hex', async () => {
    const withIdent = fakeLink({ dataB64: B64, size: 5, ident: HEX64 });
    expect(await withIdent.io.readFileFromBytesMeasured('/x/y.log', 0, 5)).toEqual({ ok: true, bytes: BYTES, size: 5, ident: HEX64 });
    const badIdent = fakeLink({ dataB64: B64, size: 5, ident: HEX64.toUpperCase() });
    expect(await badIdent.io.readFileFromBytesMeasured('/x/y.log', 0, 5)).toEqual({ ok: true, bytes: BYTES, size: 5 });
  });

  it('a bytes-only EOF answer reads as an empty success', async () => {
    const { io } = fakeLink({ dataB64: '', size: 5 });
    expect(await io.readFileFromBytesMeasured('/x/y.log', 5, 16)).toEqual({ ok: true, bytes: new Uint8Array(0), size: 5 });
  });

  it('an answer with `data` only (an agent that predates the bounded read) stays unreadable', async () => {
    const { io } = fakeLink({ data: 'hi', size: 2 });
    expect(await io.readFileFromBytesMeasured('/x/y.log', 0, 2)).toEqual({ ok: false, reason: 'unreadable' });
  });

  it('`data: null, absent: true` is absent', async () => {
    const { io } = fakeLink({ data: null, absent: true });
    expect(await io.readFileFromBytesMeasured('/x/y.log', 0, 2)).toEqual({ ok: false, reason: 'absent' });
  });
});
