// Kit wave 23, Task 7: the twg arm's composition (`server/src/kit/twgWiring.ts`) over a fixture ccrc directory and a fake link.
// Building it touches nothing; the arm and the Kit page's row read the same measured facts; what PR A cannot know is refused by its
// own cause. No binary runs and nothing reaches a network: the binary's bytes here are never the pin's.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { TWG_RELEASE } from '../../shared/twgManifest.js';
import type { IsolationReader } from '../src/isolationFacts.js';
import type { LinkFacts } from '../src/isolationWord.js';
import { ensureTwgSlot, twgBinaryPathOf, twgSlotOf, type TwgBinaryState } from '../src/kit/twgBinary.js';
import { twgArgvOf } from '../src/kit/twgPolicy.js';
import { twgNoticeOf, twgWiringOf, type TwgWiringDeps } from '../src/kit/twgWiring.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const LINUX = { platform: 'linux', arch: 'x64' };
const PR_B_CAUSES = ['twg-contract-unmeasured', 'twg-policy-unmeasured', 'twg-staging-unpassed'];
type Peer = 'local' | 'not-local' | 'unmeasured';
const ready = (locality: Peer): LinkFacts => ({
  link: 'ready', report: 'absent', peer: { locality, uid: 'unmeasured' }, serverDigests: { machine: 'unmeasured', boot: 'unmeasured' }, readySerial: 1,
});
const STATE = { connected: true, hostReport: 'absent', peer: undefined, readySerial: 1 } as unknown as NonNullable<ReturnType<TwgWiringDeps['fleetState']>>;
const readerOf = (link: LinkFacts): IsolationReader => ({
  linkOf: () => link, read: () => { throw new Error('not asked'); }, relationOf: () => { throw new Error('not asked'); }, wakingHostKey: () => 'unmeasured',
});
/** No case here reaches a network: an address nobody expected is a failure, never a request. */
const NO_FETCH = (async (at: unknown) => { throw new Error(`unexpected address ${String(at)}`); }) as unknown as typeof globalThis.fetch;
function wiring(o: { mode?: 'local' | 'remote'; link?: LinkFacts | null; platform?: { platform: string; arch: string }; dir?: string; over?: Partial<TwgWiringDeps> } = {}) {
  const dir = o.dir ?? mkTmp('ccrc-twg-wiring-');
  const link = o.link === undefined ? ready('not-local') : o.link;
  return {
    dir,
    w: twgWiringOf({
      ccrcDir: dir, mode: o.mode ?? 'remote', isolation: () => (link === null ? undefined : readerOf(link)), fleetState: () => STATE,
      now: () => 1, platform: () => o.platform ?? LINUX, fetch: NO_FETCH, ...o.over,
    }),
  };
}

describe('twgNoticeOf', () => {
  const n = { dedupeKey: 'twg-policy-minimum:9.9.9', title: 'a title', body: 'a body' };
  it('sends a push that opens the Kit page, once per key, and sends it when the store cannot say', () => {
    const sent: unknown[][] = [];
    const tell = (hasNotice: () => boolean) => { twgNoticeOf({ hasNotice }, ((...a: unknown[]) => { sent.push(a); }) as never)(n); };
    tell(() => false);
    expect(sent).toEqual([[{ kind: 'coord', sessionId: '', runId: null, title: 'a title', body: 'a body' }, 'push',
      { tag: 'twg-policy', dedupeKey: n.dedupeKey, url: '/kit', lane: 'twg' }]]);
    tell(() => true);
    expect(sent).toHaveLength(1);
    tell(() => { throw new Error('fixture'); });
    expect(sent).toHaveLength(2);
  });
});

describe('twgWiringOf', () => {
  it('building it makes nothing on disk, and a call against an unplaced binary answers that and starts nothing', async () => {
    const { dir, w } = wiring();
    expect(existsSync(twgSlotOf(dir))).toBe(false);
    expect(await w.runner.run({ kind: 'act', act: 'refresh' })).toEqual({ kind: 'binary', state: { kind: 'unplaced' } });
    expect(existsSync(twgSlotOf(dir))).toBe(false);
  });

  it.each([
    ['a peer off this box', 'remote', ready('not-local'), 'unproven', 'elsewhere', []],
    ['a peer on this box', 'remote', ready('local'), 'same', 'here', ['twg-sessions-here']],
    ['a peer not measured', 'remote', ready('unmeasured'), 'unmeasured', 'unmeasured', ['twg-host-unmeasured']],
    ['a link that is down', 'remote', { link: 'down' }, 'no-link', 'unmeasured', ['twg-host-unmeasured']],
    ['no isolation reader', 'remote', null, 'no-link', 'unmeasured', ['twg-host-unmeasured']],
    ['local mode, whatever the link says', 'local', ready('not-local'), 'local', 'here', ['twg-sessions-here']],
  ] as const)('%s: the link word, the host and the arm agree', async (_what, mode, link, word, host, causes) => {
    const { w } = wiring({ mode, link });
    expect(w.host()).toBe(host);
    expect((await w.view()).link).toBe(word);
    expect(await w.arm()).toEqual({ kind: 'refused', causes: [...causes, 'twg-binary-unplaced', ...PR_B_CAUSES] });
  });

  it('the row names the pin, the platform and what refuses the sign-in, and the binary as measured', async () => {
    const { dir, w } = wiring();
    expect(await w.view()).toEqual({ release: TWG_RELEASE.version, binary: 'unplaced', link: 'unproven', platform: 'linux-x64', signIn: 'twg-staging-unpassed', policy: 'unmeasured' });
    const bin = twgBinaryPathOf(twgSlotOf(dir), TWG_RELEASE.version);
    mkdirSync(path.dirname(bin), { recursive: true, mode: 0o700 });
    writeFileSync(bin, 'not the pinned build', { mode: 0o700 });
    expect((await w.view()).binary).toBe('mismatch');
    expect(await w.arm()).toEqual({ kind: 'refused', causes: ['twg-binary-mismatch', ...PR_B_CAUSES] });
  });

  // PR B, slice 1. The nine scenarios hold the daily read and the placement; these hold what keeps both cheap and unlosable. That one
  // read runs at a time is the lane runner's (`twg-server-wiring.test.ts`).
  it('a tick reads the policy, and the row names the minimum the read found', async () => {
    const asked: string[] = [];
    const { w } = wiring({ over: {
      readBinary: async () => ({ kind: 'placed', path: '/srv/fixture/twg' }),
      fetch: (async (at: unknown) => { asked.push(String(at)); return Response.json({ updatePolicy: { mode: 'warn', minimumVersion: '99.0.0' } }); }) as unknown as typeof globalThis.fetch,
    } });
    await w.policyTick();
    expect(asked).toEqual([TWG_RELEASE.addresses.policy]);
    expect(await w.view()).toMatchObject({ policy: 'warn', minimum: '99.0.0' });
  });

  it('the runner runs the command the injected builder answers, the one the run digest covers', async () => {
    const { dir, w } = wiring({ over: {
      readBinary: async () => ({ kind: 'placed', path: '/srv/fixture/twg' }),
      exec: () => ({ file: '/usr/bin/env', argv: ['-i', '/bin/echo', 'from the builder'] }),
    } });
    expect(await ensureTwgSlot(twgSlotOf(dir))).toEqual({ ok: true });
    expect(await w.runner.run({ kind: 'act', act: 'refresh' })).toMatchObject({ kind: 'ran', run: { exit: 0, stdout: 'from the builder\n' } });
  });

  it('the sign-in runs the command the injected builder answers too (PR B, slice 2; review 6604 F5)', async () => {
    const bytes = 'the pinned build';
    const release = { ...TWG_RELEASE, sha256: createHash('sha256').update(bytes).digest('hex') };
    const built: string[][] = [];
    const said = 'Visit: https://auth.atlassian.com/oauth/activate?user_code=ABCD-EFGH\\nCode: ABCD-EFGH\\nOpen in browser? [Y/n] ';
    const { dir, w } = wiring({ over: { release, exec: (_bin, _env, _dir, argv) => {
      built.push([...argv]);
      return { file: '/usr/bin/env', argv: ['-i', '/bin/sh', '-c', `printf '${said}'; read answer`] };
    } } });
    const bin = twgBinaryPathOf(twgSlotOf(dir), release.version);
    expect(await ensureTwgSlot(twgSlotOf(dir))).toEqual({ ok: true });
    mkdirSync(path.dirname(bin), { mode: 0o700 });
    writeFileSync(bin, bytes, { mode: 0o700 });
    built.length = 0;
    // Only the builder's own command prints a device prompt: the file in the slot is no program.
    expect(await w.signIn.start('owner-a')).toMatchObject({ kind: 'device', code: 'ABCD-EFGH' });
    expect(built).toEqual([twgArgvOf({ kind: 'act', act: 'login' })]);
    expect(await w.signIn.withNone(async () => 'gone')).toEqual({ kind: 'done', value: 'gone' });
  });

  it('a placement ends the hour a wrong file is held off: the next tick checks the new file and reads the policy', async () => {
    const bytes = 'the pinned build';
    const release = { ...TWG_RELEASE, sha256: createHash('sha256').update(bytes).digest('hex') };
    const asked: string[] = [];
    const { dir, w } = wiring({ over: { release, fetch: (async (at: unknown) => {
      asked.push(String(at));
      return String(at) === release.addresses.binary ? new Response(bytes) : Response.json({ updatePolicy: { mode: 'none', minimumVersion: '1.0.0' } });
    }) as unknown as typeof globalThis.fetch } });
    const bin = twgBinaryPathOf(twgSlotOf(dir), release.version);
    mkdirSync(path.dirname(bin), { recursive: true, mode: 0o700 });
    writeFileSync(bin, 'another build', { mode: 0o700 });
    await w.policyTick();
    expect(asked, 'a wrong file: nothing is read').toEqual([]);
    expect(await w.place()).toMatchObject({ kind: 'placed' });
    await w.policyTick();
    expect(asked).toEqual([release.addresses.binary, release.addresses.policy]);
  });

  it('a file that is not the pin\'s is hashed for the policy read once an hour, and a missing one is asked for at each tick', async () => {
    const states: readonly (readonly [TwgBinaryState, number])[] = [[{ kind: 'mismatch' }, 2], [{ kind: 'unmeasured', why: 'fixture' }, 2], [{ kind: 'unplaced' }, 4]];
    for (const [state, reads] of states) {
      let at = 1;
      let checked = 0;
      const { w } = wiring({ over: { now: () => at, readBinary: async () => { checked++; return state; } } });
      for (at of [1, 2, 60 * 60 * 1000, 60 * 60 * 1000 + 1]) await w.policyTick();
      expect(checked, state.kind).toBe(reads);
    }
  });

  it('a read whose record cannot be kept is not repeated at the next tick', async () => {
    let asked = 0;
    const { w } = wiring({ over: {
      readBinary: async () => ({ kind: 'placed', path: '/srv/fixture/twg' }),
      records: { read: () => ({ kind: 'unmeasured', detail: 'fixture' }), write: () => false },
      fetch: (async () => { asked++; return Response.json({ updatePolicy: { mode: 'none', minimumVersion: '1.0.0' } }); }) as unknown as typeof globalThis.fetch,
    } });
    await w.policyTick();
    await w.policyTick();
    expect(asked).toBe(1);
    expect(w.callFacts().policy).toEqual({ kind: 'clear' });
  });

  it('two askers get one placement, and the next one asks again', async () => {
    let asked = 0;
    const { w } = wiring({ over: { fetch: (async () => { asked++; return new Response(null, { status: 503 }); }) as unknown as typeof globalThis.fetch } });
    const [a, b] = await Promise.all([w.place(), w.place()]);
    expect(a).toEqual({ kind: 'refused', word: 'twg-unreadable', why: 'status-503' });
    expect(b).toBe(a);
    expect(asked).toBe(1);
    await w.place();
    expect(asked).toBe(2);
  });

  it('another platform is refused for Live, and shown', async () => {
    const { w } = wiring({ platform: { platform: 'darwin', arch: 'arm64' } });
    expect((await w.view()).platform).toBe('darwin-arm64');
    const arm = await w.arm();
    expect(arm.kind === 'refused' && arm.causes).toContain('twg-platform-unsupported');
  });
});
