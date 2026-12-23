// Kit wave 23, Task 7: the twg arm's composition (`server/src/kit/twgWiring.ts`) over a fixture ccrc directory and a fake link.
// Building it touches nothing; the arm and the Kit page's row read the same measured facts; what PR A cannot know is refused by its
// own cause. No binary runs and nothing reaches a network: the binary's bytes here are never the pin's.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { TWG_RELEASE } from '../../shared/twgManifest.js';
import type { IsolationReader } from '../src/isolationFacts.js';
import type { LinkFacts } from '../src/isolationWord.js';
import { twgBinaryPathOf, twgSlotOf } from '../src/kit/twgBinary.js';
import { twgWiringOf, type TwgWiringDeps } from '../src/kit/twgWiring.js';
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
function wiring(o: { mode?: 'local' | 'remote'; link?: LinkFacts | null; platform?: { platform: string; arch: string }; dir?: string } = {}) {
  const dir = o.dir ?? mkTmp('ccrc-twg-wiring-');
  const link = o.link === undefined ? ready('not-local') : o.link;
  return {
    dir,
    w: twgWiringOf({
      ccrcDir: dir, mode: o.mode ?? 'remote', isolation: () => (link === null ? undefined : readerOf(link)), fleetState: () => STATE,
      now: () => 1, platform: () => o.platform ?? LINUX,
    }),
  };
}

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

  it('another platform is refused for Live, and shown', async () => {
    const { w } = wiring({ platform: { platform: 'darwin', arch: 'arm64' } });
    expect((await w.view()).platform).toBe('darwin-arm64');
    const arm = await w.arm();
    expect(arm.kind === 'refused' && arm.causes).toContain('twg-platform-unsupported');
  });
});
