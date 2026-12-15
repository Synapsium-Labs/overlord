// `bytesOnly` on a bounded `readFrom`: a caller that reads the BYTES asks for them once. The agent then answers `dataB64`
// alone, where it used to answer a lossy UTF-8 `data` beside it that every byte reader ignored (so each bounded read moved
// its bytes twice over the link). Every other answer is what it was, key for key.
import { afterEach, describe, expect, it } from 'vitest';
import { rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { RunningAgent } from '../src/server.js';
import { boot, makeFixture, TestClient, type Fixture } from './helpers.js';

interface Res { ok: boolean; err?: string; [k: string]: unknown }

describe('readFrom with maxBytes and bytesOnly', () => {
  let agent: RunningAgent | undefined;
  let fixture: Fixture | undefined;
  let client: TestClient | undefined;
  let id = 0;

  afterEach(async () => {
    client?.ws.close();
    client = undefined;
    if (agent) await agent.close();
    agent = undefined;
    if (fixture) {
      for (const d of [fixture.home, fixture.projectsRoot, fixture.outside]) rmSync(d, { recursive: true, force: true });
    }
    fixture = undefined;
  });

  async function open(): Promise<Fixture> {
    fixture = makeFixture();
    agent = await boot(fixture);
    client = new TestClient(agent.port);
    await client.hello();
    return fixture;
  }

  /** A file under the registry root the agent reads, holding `bytes`. */
  async function fileOf(bytes: Buffer): Promise<string> {
    const f = await open();
    const file = path.join(f.home, '.cc-sessions', 'x.log');
    writeFileSync(file, bytes);
    return file;
  }

  // 'a' + U+00E9 (2 bytes) + 0xff 0xfe (not UTF-8) + U+20AC (3 bytes) + 'z'
  const MIXED = Buffer.concat([Buffer.from('a'), Buffer.from('é'), Buffer.from([0xff, 0xfe]), Buffer.from('€'), Buffer.from('z')]);

  it('answers no `data` key: `dataB64` is the exact bytes, a split multibyte character and non-UTF-8 bytes included', async () => {
    const file = await fileOf(MIXED);
    // The bound of 5 cuts U+20AC after its first byte.
    const res = await client!.req<Res>(++id, { op: 'readFrom', path: file, offset: 0, maxBytes: 5, bytesOnly: true });
    expect(res.ok).toBe(true);
    expect(res).not.toHaveProperty('data');
    expect(Buffer.from(res.dataB64 as string, 'base64')).toEqual(MIXED.subarray(0, 5));
    expect(res.size).toBe(MIXED.length);
    const whole = await client!.req<Res>(++id, { op: 'readFrom', path: file, offset: 0, maxBytes: 1024, bytesOnly: true });
    expect(whole).not.toHaveProperty('data');
    expect(Buffer.from(whole.dataB64 as string, 'base64')).toEqual(MIXED);
  });

  it('reads from an offset, bounded', async () => {
    const file = await fileOf(MIXED);
    const res = await client!.req<Res>(++id, { op: 'readFrom', path: file, offset: 4, maxBytes: 3, bytesOnly: true });
    expect(res).not.toHaveProperty('data');
    expect(Buffer.from(res.dataB64 as string, 'base64')).toEqual(MIXED.subarray(4, 7));
    expect(res.size).toBe(MIXED.length);
  });

  it('the same request without `bytesOnly` answers `data` and `dataB64` as it always did', async () => {
    const file = await fileOf(MIXED);
    const res = await client!.req<Res>(++id, { op: 'readFrom', path: file, offset: 0, maxBytes: 5 });
    expect(res.ok).toBe(true);
    expect(res.data).toBe(MIXED.subarray(0, 5).toString('utf8'));
    expect(res.dataB64).toBe(MIXED.subarray(0, 5).toString('base64'));
    expect(res.size).toBe(MIXED.length);
  });

  it('an unbounded request answers `data` and `size`, no `dataB64`, as it always did', async () => {
    const file = await fileOf(Buffer.from('abcdefghij'));
    const res = await client!.req<Res>(++id, { op: 'readFrom', path: file, offset: 4 });
    expect(res.ok).toBe(true);
    expect(res.data).toBe('efghij');
    expect(res.size).toBe(10);
    expect(res).not.toHaveProperty('dataB64');
  });

  it('EOF with `bytesOnly` answers an empty `dataB64` and the size, no `data`', async () => {
    const file = await fileOf(Buffer.from('abcdefghij'));
    const res = await client!.req<Res>(++id, { op: 'readFrom', path: file, offset: 10, maxBytes: 16, bytesOnly: true });
    expect(res).toMatchObject({ ok: true, dataB64: '', size: 10 });
    expect(res).not.toHaveProperty('data');
    expect(res).not.toHaveProperty('ident');
  });

  it('a missing file with `bytesOnly` answers `data: null, absent: true`', async () => {
    const f = await open();
    const res = await client!.req<Res>(++id, {
      op: 'readFrom', path: path.join(f.home, '.cc-sessions', 'nope.log'), offset: 0, maxBytes: 16, bytesOnly: true,
    });
    expect(res).toMatchObject({ ok: true, data: null, absent: true });
    expect(res).not.toHaveProperty('dataB64');
  });

  // The existing `maxBytes` stance: a frame that says one thing and says it wrongly is malformed, not a request to guess at.
  it.each([
    ['`bytesOnly` without `maxBytes`', { bytesOnly: true }],
    ['`bytesOnly: false`', { maxBytes: 16, bytesOnly: false }],
    ['`bytesOnly: 1`', { maxBytes: 16, bytesOnly: 1 }],
    ['`bytesOnly: "yes"`', { maxBytes: 16, bytesOnly: 'yes' }],
    ['`bytesOnly: true` beside an invalid `maxBytes`', { maxBytes: 0, bytesOnly: true }],
  ])('a frame with %s is answered bad-request', async (_name, extra) => {
    const file = await fileOf(Buffer.from('abcdefghij'));
    const res = await client!.req<Res>(++id, { op: 'readFrom', path: file, offset: 0, ...extra });
    expect(res.ok).toBe(false);
    expect(res.err).toBe('bad-request');
  });
});
