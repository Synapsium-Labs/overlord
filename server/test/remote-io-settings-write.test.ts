// Settings plan 2026-12-13, wave S6, step 2: the remote arm of `FleetIO.settingsWrite` (`server/src/remote/io.ts`) builds with the
// one builder first, gates on `ready.ops`, sends the one request frame under the op's deadline, and reads the answer through
// `readSettingsWriteAnswer`. `remote-io-testbox-kit.test.ts` is the model. Nothing reaches a box: the client is a fake.
import { describe, expect, it, vi } from 'vitest';
import { createIo } from '../src/remote/io.js';
import { AgentOpError, LinkNotSentError } from '../src/remote/errors.js';
import { localIO } from '../src/io.js';
import { SETTINGS_WRITE_OP, SETTINGS_WRITE_OP_REQUEST_TIMEOUT_MS, type SettingsWriteCall } from '../../shared/settings-write.js';

const NODE_ID = '0123abcd-4567-89ab-cdef-0123456789ab';
const SHOW: SettingsWriteCall = { sub: 'show' };
const SET: SettingsWriteCall = { sub: 'set', key: 'CCRC_EXAMPLE', value: 'v', expect: 'old' };
const UNSET: SettingsWriteCall = { sub: 'set', key: 'CCRC_EXAMPLE', unset: true, expect: '' };

const ioWith = (request: unknown, agentOps: string[] | undefined = [SETTINGS_WRITE_OP]) => createIo({ state: { agentOps }, request } as never);
const exited = { t: 'res', id: 1, ok: true, kind: 'exited', code: 0, stdout: 'written: done\n', fleetIdentity: NODE_ID };

describe('FleetIO.settingsWrite, the remote arm', () => {
  it('sends the one frame with the op and the typed fields, under the op deadline', async () => {
    const request = vi.fn(async () => exited);
    await ioWith(request).settingsWrite(SHOW);
    await ioWith(request).settingsWrite(SET);
    await ioWith(request).settingsWrite(UNSET);
    expect(request.mock.calls).toEqual([
      [{ t: 'req', op: 'settings-write', sub: 'show' }, SETTINGS_WRITE_OP_REQUEST_TIMEOUT_MS],
      [{ t: 'req', op: 'settings-write', sub: 'set', key: 'CCRC_EXAMPLE', value: 'v', expect: 'old' }, SETTINGS_WRITE_OP_REQUEST_TIMEOUT_MS],
      [{ t: 'req', op: 'settings-write', sub: 'set', key: 'CCRC_EXAMPLE', unset: true, expect: '' }, SETTINGS_WRITE_OP_REQUEST_TIMEOUT_MS],
    ]);
    expect(SETTINGS_WRITE_OP_REQUEST_TIMEOUT_MS).toBe(52_000);
  });

  it('the node\'s outcome is answered without its fleetIdentity', async () => {
    expect(await ioWith(async () => exited).settingsWrite(SET)).toEqual({ kind: 'exited', code: 0, stdout: 'written: done\n' });
    expect(await ioWith(async () => ({ t: 'res', id: 1, ok: true, kind: 'busy', fleetIdentity: null })).settingsWrite(SET)).toEqual({ kind: 'busy' });
  });

  it('an agent whose ready ops lack the op is never sent it: unsupported', async () => {
    const request = vi.fn(async () => exited);
    expect(await ioWith(request, ['models']).settingsWrite(SHOW)).toEqual({ kind: 'unsupported' });
    expect(request).not.toHaveBeenCalled();
  });

  it('before the first ready frame (no ops) nothing is sent: not-started', async () => {
    const request = vi.fn(async () => exited);
    expect(await createIo({ state: {}, request } as never).settingsWrite(SHOW)).toEqual({ kind: 'not-started' });
    expect(request).not.toHaveBeenCalled();
  });

  it('the builder refuses before anything is sent: refused', async () => {
    const request = vi.fn(async () => exited);
    expect(await ioWith(request).settingsWrite({ sub: 'set', key: 'CCRC_EXAMPLE', value: '-x', expect: '' })).toEqual({ kind: 'refused', why: 'bad-value' });
    expect(await ioWith(request).settingsWrite({ sub: 'set', key: 'nope', value: 'x', expect: '' })).toEqual({ kind: 'refused', why: 'bad-key' });
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    ['an empty body', {}],
    ['a kind off the grammar', { kind: 'exploded', fleetIdentity: null }],
    ['a bad fleetIdentity', { kind: 'busy', fleetIdentity: 'not-an-id' }],
    ['an exit code off range', { kind: 'exited', code: 300, stdout: '', fleetIdentity: null }],
  ])('%s is no answer to trust: lost', async (_n, body) => {
    expect(await ioWith(async () => ({ t: 'res', id: 1, ok: true, ...body })).settingsWrite(SHOW)).toEqual({ kind: 'lost' });
  });

  it('bad-request is unsupported, a frame that never left is not-started, any other fault is lost', async () => {
    expect(await ioWith(async () => { throw new AgentOpError('bad-request', null); }).settingsWrite(SHOW)).toEqual({ kind: 'unsupported' });
    expect(await ioWith(async () => { throw new LinkNotSentError('disconnected'); }).settingsWrite(SHOW)).toEqual({ kind: 'not-started' });
    expect(await ioWith(async () => { throw new AgentOpError('timeout', null); }).settingsWrite(SHOW)).toEqual({ kind: 'lost' });
    expect(await ioWith(async () => { throw new Error('timeout'); }).settingsWrite(SHOW)).toEqual({ kind: 'lost' });
  });
});

describe('FleetIO.settingsWrite, the bare local io', () => {
  it('has no configured home: unsupported', async () => {
    expect(await localIO.settingsWrite(SHOW)).toEqual({ kind: 'unsupported' });
  });
});
