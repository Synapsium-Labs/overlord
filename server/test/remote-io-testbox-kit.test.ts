// Kit W25, Task 5 (plan docs/superpowers/plans/2026-12-18-kit-w25-install.md; D-9954): the remote arm of `FleetIO.testboxKit`
// (`server/src/remote/io.ts`) gates on `ready.ops`, sends the one request frame, and answers what
// `shared/agent-protocol.ts#readTestboxKitReply` reads for that request; and the local arm answers `no-op`. Nothing reaches a
// box: the client is a fake.
import { describe, expect, it, vi } from 'vitest';
import { createIo } from '../src/remote/io.js';
import { AgentOpError, LinkNotSentError } from '../src/remote/errors.js';
import { localIO, localIOFor } from '../src/io.js';
import { TESTBOX_KIT_OP, TESTBOX_KIT_REQUEST_MS, type TestboxKitReq } from '../../shared/agent-protocol.js';

const ID = 'ab'.repeat(16);
const HASH = 'e'.repeat(64);
const FETCH: TestboxKitReq = { act: 'fetch', installId: ID, source: { kind: 'repo', repo: 'owner-a/repo-a', path: null, ref: null } };
const RELEASE: TestboxKitReq = { act: 'release', installId: ID, tarSha256: HASH };
const DROP: TestboxKitReq = { act: 'drop', installId: ID };
const REFUSED = { t: 'kit.state', installId: ID, state: 'refused', refusal: 'box-busy', detail: null, check: null };
const ACTED = { t: 'kit.acted', installId: ID, act: 'release', outcome: 'done' };

const ioWith = (request: unknown, agentOps: string[] = [TESTBOX_KIT_OP]) => createIo({ state: { agentOps }, request } as never);

describe('FleetIO.testboxKit, the remote arm', () => {
  it('an agent whose ready ops lack the op is never sent it: no-op', async () => {
    const request = vi.fn(async () => ({}));
    expect(await ioWith(request, ['testbox', 'testbox-capture']).testboxKit(FETCH)).toEqual({ ok: false, reason: 'no-op' });
    // Before the link's first ready frame no agent has said what it answers (`agentOps` unset).
    expect(await createIo({ state: {}, request } as never).testboxKit(FETCH)).toEqual({ ok: false, reason: 'no-op' });
    expect(request).not.toHaveBeenCalled();
  });

  it('sends the one request frame with the op and the request body, under the longer deadline', async () => {
    const request = vi.fn(async () => ({ t: 'res', id: 1, ok: true, reply: REFUSED }));
    await ioWith(request).testboxKit(FETCH);
    expect(request).toHaveBeenCalledExactlyOnceWith({ t: 'req', op: 'testbox-kit', ...FETCH }, TESTBOX_KIT_REQUEST_MS);
    expect(TESTBOX_KIT_REQUEST_MS).toBeGreaterThan(10 * 60_000);
  });

  it('a fetch is answered by its terminal state', async () => {
    expect(await ioWith(async () => ({ t: 'res', id: 1, ok: true, reply: REFUSED })).testboxKit(FETCH)).toEqual({ ok: true, reply: REFUSED });
  });

  it('a release and a drop are answered by their kit.acted', async () => {
    expect(await ioWith(async () => ({ t: 'res', id: 1, ok: true, reply: ACTED })).testboxKit(RELEASE)).toEqual({ ok: true, reply: ACTED });
    const dropped = { ...ACTED, act: 'drop' };
    expect(await ioWith(async () => ({ t: 'res', id: 1, ok: true, reply: dropped })).testboxKit(DROP)).toEqual({ ok: true, reply: dropped });
  });

  it.each(['timeout', 'transport', 'box-unsupported'] as const)('the agent\'s word %s is passed on', async (reason) => {
    expect(await ioWith(async () => ({ t: 'res', id: 1, ok: true, reason })).testboxKit(FETCH)).toEqual({ ok: false, reason });
  });

  it('the agent can not say no-op: that word is the server\'s own, so it is no answer to trust', async () => {
    expect(await ioWith(async () => ({ t: 'res', id: 1, ok: true, reason: 'no-op' })).testboxKit(FETCH)).toEqual({ ok: false, reason: 'transport' });
  });

  it.each([
    ['a non-terminal state for a fetch', { reply: { ...REFUSED, state: 'queued', refusal: null } }, FETCH],
    ['a state for another install', { reply: { ...REFUSED, installId: 'cd'.repeat(16) } }, FETCH],
    ['a kit.acted for a fetch', { reply: ACTED }, FETCH],
    ['a kit.state for a release', { reply: REFUSED }, RELEASE],
    ['a kit.acted for another act', { reply: { ...ACTED, act: 'drop' } }, RELEASE],
    ['a frame off its shape', { reply: { t: 'kit.acted', installId: ID } }, RELEASE],
    ['an empty body', {}, FETCH],
    ['both a reply and a reason', { reply: REFUSED, reason: 'timeout' }, FETCH],
  ] as const)('%s is no answer to trust: transport', async (_n, body, req) => {
    expect(await ioWith(async () => ({ t: 'res', id: 1, ok: true, ...body })).testboxKit(req)).toEqual({ ok: false, reason: 'transport' });
  });

  it('a frame that never left, an agent error and a plain fault are transport; the request deadline is timeout', async () => {
    expect(await ioWith(async () => { throw new LinkNotSentError('disconnected'); }).testboxKit(FETCH)).toEqual({ ok: false, reason: 'transport' });
    expect(await ioWith(async () => { throw new AgentOpError('bad-request', null); }).testboxKit(FETCH)).toEqual({ ok: false, reason: 'transport' });
    expect(await ioWith(async () => { throw new AgentOpError('timeout', null); }).testboxKit(FETCH)).toEqual({ ok: false, reason: 'transport' });
    expect(await ioWith(async () => { throw new Error('disconnected'); }).testboxKit(FETCH)).toEqual({ ok: false, reason: 'transport' });
    expect(await ioWith(async () => { throw new Error('timeout'); }).testboxKit(FETCH)).toEqual({ ok: false, reason: 'timeout' });
  });
});

describe('FleetIO.testboxKit, the local arm', () => {
  it('has no agent link: no-op, for the bare localIO and for a configured home', async () => {
    expect(await localIO.testboxKit(FETCH)).toEqual({ ok: false, reason: 'no-op' });
    expect(await localIOFor('/nonexistent-home-for-test').testboxKit(RELEASE)).toEqual({ ok: false, reason: 'no-op' });
  });
});
