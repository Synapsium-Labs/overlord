// The own-lists recipe's transport (Overlord own lists W2, task 2): `server/src/testboxCapture.ts#testboxCaptureTransport` maps
// an OWN-LISTS job's rows as a frames job's, with the role in place of the part, and the two io arms (`remote/io.ts`,
// `io.ts#localTestboxCapture`) carry the recipe and the role. Twin of `frames-transport.test.ts`; nothing reaches a box.
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as testboxOp from '../../agent/src/testboxOp.js';
import { testboxCaptureTransport } from '../src/testboxCapture.js';
import { localIOFor, localTestboxCapture, type CaptureAsked } from '../src/io.js';
import type { BuildCaptureUnavailable } from '../src/buildCaptureLane.js';
import { createIo, FRAMES_BAD_REQUEST_DETAIL, OWN_LISTS_BAD_REQUEST_DETAIL } from '../src/remote/io.js';
import { AgentOpError } from '../src/remote/errors.js';
import { OWN_LISTS_UNREAD_DETAIL, TESTBOX_CAPTURE_OP, type TestboxCaptureOutcome, type TestboxCaptureReply } from '../../shared/agent-protocol.js';
import type { CaptureRefusal } from '../../shared/claudeBuildCapture.js';
import type { BuildCaptureResult } from '../../shared/claudeBuildTrust.js';
import { OWN_LISTS_CHECKS, type OwnListsCaptureResult } from '../../shared/ownListsResult.js';

const BUILD = '2.1.332';
const ROLE = 'overlord' as const;
const TRUST: BuildCaptureResult = { build: BUILD, pass: true, cwd: true, output: 'verdict: pass (40 records)' };

function ownListsResult(): OwnListsCaptureResult {
  return {
    recipe: 'own-lists', version: '0123456789abcdef', build: BUILD, role: ROLE, digest: 'a'.repeat(64), word: 'listed',
    skills: ['alpha', 'beta'], agents: ['gamma'], builtInTypes: ['general-purpose'],
    evidence: OWN_LISTS_CHECKS.map((check) => ({ check, clean: true, detail: null })), detail: null,
  };
}
const RESULT = ownListsResult();

const reply = (outcome: TestboxCaptureOutcome, over: Partial<TestboxCaptureReply> = {}): CaptureAsked => ({
  ok: true, reply: { outcome, refusal: null, result: null, detail: null, ownLists: null, ...over },
});
const refused = (refusal: CaptureRefusal): CaptureAsked => reply('refused', { refusal, detail: `refused: ${refusal}` });
const via = (asked: CaptureAsked | Error) => testboxCaptureTransport(() => ({
  testboxCapture: async () => { if (asked instanceof Error) throw asked; return asked; },
}));
const run = (asked: CaptureAsked | Error) => via(asked).capture({ build: BUILD, recipe: 'own-lists', role: ROLE });
const un = (why: BuildCaptureUnavailable) => ({ kind: 'unavailable', why });

afterEach(() => { vi.restoreAllMocks(); });

describe('testboxCaptureTransport, an own-lists job: every row maps as a frames job\'s', () => {
  it('asks for the job build, the recipe and the role, once', async () => {
    const testboxCapture = vi.fn(async (): Promise<CaptureAsked> => ({ ok: false, reason: 'no-op' }));
    await testboxCaptureTransport(() => ({ testboxCapture })).capture({ build: BUILD, recipe: 'own-lists', role: ROLE });
    expect(testboxCapture).toHaveBeenCalledExactlyOnceWith(BUILD, 'own-lists', ROLE);
  });
  it('answered with an own-lists result: answered, the result handed on unread', async () => {
    expect(await run(reply('answered', { ownLists: RESULT }))).toEqual({ kind: 'answered', result: RESULT });
  });
  it('answered with ownLists null (even beside a trust result), or a reply omitting it: unanswered', async () => {
    expect(await run(reply('answered', { ownLists: null }))).toEqual(un('unanswered'));
    expect(await run(reply('answered', { result: TRUST, ownLists: null }))).toEqual(un('unanswered'));
    const bare: CaptureAsked = { ok: true, reply: { outcome: 'answered', refusal: null, result: null, detail: null } };
    expect(await run(bare)).toEqual(un('unanswered'));
  });
  it('unread: an own-lists job\'s unread, with the detail and no log line; any other recipe\'s job reads it as unanswered', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await run(reply('unread', { detail: 'skewed' }))).toEqual({ kind: 'unread', detail: 'skewed' });
    expect(await run(reply('unread'))).toEqual({ kind: 'unread' });
    expect(warn).not.toHaveBeenCalled();
    expect(await via(reply('unread', { detail: 'x' })).capture({ build: BUILD })).toEqual(un('unanswered'));
    expect(await via(reply('unread')).capture({ build: BUILD, recipe: 'frames', part: 0 })).toEqual(un('unanswered'));
    expect(await via(reply('unread')).capture({ build: BUILD, recipe: 'delivery', part: 0 })).toEqual(un('unanswered'));
  });
  it('not-taken: recipe-not-run, with the detail; a trust job\'s stays no-runner', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await run(reply('not-taken', { detail: 'older box' }))).toEqual({ kind: 'unavailable', why: 'recipe-not-run', detail: 'older box' });
    expect(await run(reply('not-taken'))).toEqual({ kind: 'unavailable', why: 'recipe-not-run' });
    expect(warn).not.toHaveBeenCalled();
    expect(await via(reply('not-taken', { detail: 'x' })).capture({ build: BUILD })).toEqual(un('no-runner'));
  });
  it.each(['unconfigured', 'unreachable', 'bad-answer'] as const)('%s: no-test-box', async (o) => {
    expect(await run(reply(o, { detail: 'why' }))).toEqual(un('no-test-box'));
  });
  it('refusals map as for any job', async () => {
    expect(await run(refused('not-test-box'))).toEqual(un('no-test-box'));
    expect(await run(refused('no-runner'))).toEqual(un('no-runner'));
    expect(await run(refused('build-absent'))).toEqual(un('build-absent'));
    expect(await run(refused('path-refused'))).toEqual(un('path-refused'));
    expect(await run(refused('capture-id-used'))).toEqual(un('unanswered'));
  });
  it('unanswered, a thrown call and every seam word map as for any job', async () => {
    expect(await run(reply('unanswered'))).toEqual(un('unanswered'));
    expect(await run(new Error('boom'))).toEqual(un('unanswered'));
    expect(await run({ ok: false, reason: 'no-op' })).toEqual(un('no-runner'));
    expect(await run({ ok: false, reason: 'unanswered' })).toEqual(un('unanswered'));
    expect(await run({ ok: false, reason: 'not-started' })).toEqual(un('not-started'));
    expect(await run({ ok: false, reason: 'busy' })).toEqual(un('busy'));
  });
  it('answered with no own-lists result logs its detail; one with a result logs nothing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await run(reply('answered', { detail: 'timed out' }));
    expect(warn.mock.calls.map((c) => String(c[0]))).toEqual([`ccrc-server: build capture ${BUILD}: answered, no verdict: timed out`]);
    warn.mockClear();
    await run(reply('answered', { ownLists: RESULT, detail: 'kept' }));
    expect(warn).not.toHaveBeenCalled();
  });
  it('an own-lists job with no role is not-started and is never asked', async () => {
    const testboxCapture = vi.fn(async (): Promise<CaptureAsked> => reply('answered', { ownLists: RESULT }));
    expect(await testboxCaptureTransport(() => ({ testboxCapture })).capture({ build: BUILD, recipe: 'own-lists' })).toEqual(un('not-started'));
    expect(testboxCapture).not.toHaveBeenCalled();
  });
  it('a frames job still reads frames, never ownLists', async () => {
    const framesOnly: CaptureAsked = { ok: true, reply: { outcome: 'answered', refusal: null, result: null, detail: null, ownLists: RESULT } };
    expect(await testboxCaptureTransport(() => ({ testboxCapture: async () => framesOnly })).capture({ build: BUILD, recipe: 'frames', part: 0 }))
      .toEqual(un('unanswered'));
  });
});

describe('the remote arm of FleetIO.testboxCapture, an own-lists ask', () => {
  const GOOD = { outcome: 'answered', refusal: null, result: null, detail: null, ownLists: RESULT };
  const ioOf = (request: unknown) => createIo({ state: { agentOps: [TESTBOX_CAPTURE_OP] }, request } as never);
  it('sends exactly the build, the recipe and the role, and reads the reply as an own-lists reply', async () => {
    const request = vi.fn(async () => GOOD);
    expect(await ioOf(request).testboxCapture(BUILD, 'own-lists', ROLE)).toEqual({ ok: true, reply: GOOD });
    expect(request).toHaveBeenCalledExactlyOnceWith({ t: 'req', op: TESTBOX_CAPTURE_OP, build: BUILD, recipe: 'own-lists', role: ROLE }, expect.any(Number));
  });
  // A result for this build and role that this side's reader refuses: another release's shape (a word it does not know).
  const SKEWED = { ...RESULT, word: 'a-word-from-a-newer-release' };
  const UNREAD_REPLY = { outcome: 'unread', refusal: null, result: null, detail: OWN_LISTS_UNREAD_DETAIL, ownLists: null };
  it('an agent of this release answers unread: the reader admits it and it is handed on as it is', async () => {
    expect(await ioOf(async () => UNREAD_REPLY).testboxCapture(BUILD, 'own-lists', ROLE)).toEqual({ ok: true, reply: UNREAD_REPLY });
  });
  it('an older agent sends the unread-shaped result as answered: it reaches the lane as unread, never unanswered', async () => {
    const asked = await ioOf(async () => ({ ...GOOD, ownLists: SKEWED })).testboxCapture(BUILD, 'own-lists', ROLE);
    expect(asked).toEqual({ ok: true, reply: UNREAD_REPLY });
    const io = ioOf(async () => ({ ...GOOD, ownLists: SKEWED }));
    expect(await testboxCaptureTransport(() => io).capture({ build: BUILD, recipe: 'own-lists', role: ROLE }))
      .toEqual({ kind: 'unread', detail: OWN_LISTS_UNREAD_DETAIL });
    const io2 = ioOf(async () => UNREAD_REPLY);
    expect(await testboxCaptureTransport(() => io2).capture({ build: BUILD, recipe: 'own-lists', role: ROLE }))
      .toEqual({ kind: 'unread', detail: OWN_LISTS_UNREAD_DETAIL });
  });
  it('an unread-shaped result whose envelope is off shape, or that names another build or role, stays unanswered', async () => {
    const unanswered = { ok: false, reason: 'unanswered' };
    const ask = (r: unknown) => ioOf(async () => r).testboxCapture(BUILD, 'own-lists', ROLE);
    expect(await ask({ ...GOOD, ownLists: SKEWED, outcome: 'a-newer-outcome' })).toEqual(unanswered);
    expect(await ask({ ...GOOD, ownLists: SKEWED, detail: 7 })).toEqual(unanswered);
    expect(await ask({ ...GOOD, ownLists: SKEWED, result: TRUST })).toEqual(unanswered);
    expect(await ask({ outcome: 'answered', ownLists: SKEWED })).toEqual(unanswered);
    expect(await ask({ ...GOOD, ownLists: { ...SKEWED, build: '2.1.999' } })).toEqual(unanswered);
    expect(await ask({ ...GOOD, ownLists: { ...SKEWED, role: 'auditor' } })).toEqual(unanswered);
    expect(await ask({ ...GOOD, ownLists: { ...SKEWED, recipe: 'frames' } })).toEqual(unanswered);
    expect(await ask({ ...GOOD, outcome: 'unanswered', ownLists: SKEWED })).toEqual(unanswered);
  });
  it('an unread reply to any other recipe\'s ask is no answer: unanswered', async () => {
    const ioFor = (r: unknown) => ioOf(async () => r);
    const bare = { outcome: 'unread', refusal: null, result: null, detail: null };
    expect(await ioFor(bare).testboxCapture(BUILD)).toEqual({ ok: false, reason: 'unanswered' });
    expect(await ioFor({ ...bare, delivery: null }).testboxCapture(BUILD, 'delivery', 0)).toEqual({ ok: false, reason: 'unanswered' });
    expect(await ioFor({ ...bare, frames: null }).testboxCapture(BUILD, 'frames', 0)).toEqual({ ok: false, reason: 'unanswered' });
  });
  it('a result for another role, or a reply with no ownLists field, is unanswered', async () => {
    const other = { ...RESULT, role: 'auditor' };
    expect(await ioOf(async () => ({ ...GOOD, ownLists: other })).testboxCapture(BUILD, 'own-lists', ROLE)).toEqual({ ok: false, reason: 'unanswered' });
    const { ownLists: _o, ...bare } = GOOD;
    expect(await ioOf(async () => bare).testboxCapture(BUILD, 'own-lists', ROLE)).toEqual({ ok: false, reason: 'unanswered' });
  });
  it('an own-lists ask with no role is never sent: not-started', async () => {
    const request = vi.fn();
    const asked = await (ioOf(request).testboxCapture as (...a: unknown[]) => Promise<CaptureAsked>)(BUILD, 'own-lists');
    expect(asked).toEqual({ ok: false, reason: 'not-started' });
    expect(request).not.toHaveBeenCalled();
  });
  it('an agent that answers bad-request is not-taken, ownLists null, with the own-lists detail', async () => {
    const io = ioOf(async () => { throw new AgentOpError('bad-request', null); });
    expect(await io.testboxCapture(BUILD, 'own-lists', ROLE)).toEqual({
      ok: true, reply: { outcome: 'not-taken', refusal: null, result: null, detail: OWN_LISTS_BAD_REQUEST_DETAIL, ownLists: null },
    });
    expect(OWN_LISTS_BAD_REQUEST_DETAIL).toContain('own-lists');
    expect(OWN_LISTS_BAD_REQUEST_DETAIL).not.toEqual(FRAMES_BAD_REQUEST_DETAIL);
  });
  it('through the transport that bad-request is recipe-not-run with the detail', async () => {
    const io = ioOf(async () => { throw new AgentOpError('bad-request', null); });
    expect(await testboxCaptureTransport(() => io).capture({ build: BUILD, recipe: 'own-lists', role: ROLE }))
      .toEqual({ kind: 'unavailable', why: 'recipe-not-run', detail: OWN_LISTS_BAD_REQUEST_DETAIL });
  });
  it('a build-trust job\'s bad-request stays unanswered', async () => {
    const io = ioOf(async () => { throw new AgentOpError('bad-request', null); });
    expect(await io.testboxCapture(BUILD)).toEqual({ ok: false, reason: 'unanswered' });
  });
  it('an own-lists ask to an agent without the op: no-op, nothing sent', async () => {
    const request = vi.fn();
    const io = createIo({ state: { agentOps: ['testbox'] }, request } as never);
    expect(await io.testboxCapture(BUILD, 'own-lists', ROLE)).toEqual({ ok: false, reason: 'no-op' });
    expect(request).not.toHaveBeenCalled();
  });
});

describe('the local arm of FleetIO.testboxCapture, an own-lists ask', () => {
  it('an own-lists ask with no role is never run: not-started, at the function and through localIOFor', async () => {
    expect(await localTestboxCapture(BUILD, '/nonexistent-fixture-home', 'own-lists')).toEqual({ ok: false, reason: 'not-started' });
    const asked = await (localIOFor('/nonexistent-fixture-home').testboxCapture as (...a: unknown[]) => Promise<CaptureAsked>)(BUILD, 'own-lists');
    expect(asked).toEqual({ ok: false, reason: 'not-started' });
  });
  it('an own-lists ask with a role hands the role to the box-side capture, as the role and never as a part', async () => {
    const ended: TestboxCaptureReply = { outcome: 'answered', refusal: null, result: null, detail: null, ownLists: RESULT };
    const capture = vi.spyOn(testboxOp, 'captureTestbox').mockResolvedValue(ended);
    const home = '/nonexistent-fixture-home';
    expect(await localTestboxCapture(BUILD, home, 'own-lists', ROLE)).toEqual({ ok: true, reply: ended });
    expect(capture).toHaveBeenCalledExactlyOnceWith(BUILD, expect.anything(), home, 'own-lists', undefined, ROLE);
    capture.mockClear();
    const asked = await (localIOFor(home).testboxCapture as (...a: unknown[]) => Promise<CaptureAsked>)(BUILD, 'own-lists', ROLE);
    expect(asked).toEqual({ ok: true, reply: ended });
    expect(capture).toHaveBeenCalledExactlyOnceWith(BUILD, expect.anything(), home, 'own-lists', undefined, ROLE);
  });
});
