// L4 delivery, context C12 (Kit): the twg arm's composition, its parts built once per server (Kit wave 23, Task 7; plan
// docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md, Points 2, 4 and 7), so `buildServer` holds one value and every consumer
// reads the same slot, pin and facts: the gateway's runner, the sign-in doors, the Kit page's row, and the Live arm of the
// `kit-gateway-cli` row. It decides nothing: `twgArm.ts` (L1) reads the facts gathered here.
//
// NOTHING RUNS WHEN IT IS BUILT. No file is read, no directory made and no process started until a door or a call asks.
//
// WHAT PR A CANNOT KNOW IS SAID, NEVER ASSUMED: nothing writes the staging record, the recorded contract or the release's update
// policy yet (PR B does), so each reads as absent here and the arm refuses Live for each by its own cause.
import { spawn } from 'node:child_process';
import { constants as osConstants } from 'node:os';
import type { TwgServiceView } from '../../../shared/kit.js';
import { TWG_MANIFEST } from '../../../shared/twgManifest.js';
import type { IsolationReader } from '../isolationFacts.js';
import { linkKernel } from '../isolationWord.js';
import { twgArmOf, twgHostOf, twgSignInRefusalOf, twgStagingPassed, type TwgArmFacts, type TwgArmVerdict, type TwgHost, type TwgLinkKernel } from './twgArm.js';
import { readTwgBinary, twgSlotOf } from './twgBinary.js';
import { twgContractHolds, twgPolicyOf } from './twgOutcome.js';
import { makeTwgRunner, type TwgRunner } from './twgRunner.js';
import { makeTwgSignIn, type TwgSignIn } from './twgSession.js';

export interface TwgWiringDeps {
  readonly ccrcDir: string;
  readonly mode: 'local' | 'remote';
  /** The isolation word's reader and the live fleet state; either absent (a test, a script) reads `no-link`. */
  readonly isolation: () => IsolationReader | undefined;
  readonly fleetState: () => Parameters<IsolationReader['linkOf']>[0] | undefined;
  readonly now: () => number;
  /** `process.platform` and `process.arch` when absent (ruling A8: measured at run time). */
  readonly platform?: () => { platform: string; arch: string };
}

export interface TwgWiring {
  readonly slot: string;
  readonly runner: TwgRunner;
  readonly signIn: TwgSignIn;
  readonly host: () => TwgHost;
  readonly staging: () => unknown;
  readonly platform: () => { platform: string; arch: string };
  /** What Live on the `kit-gateway-cli` row asks, measured now. */
  arm(): Promise<TwgArmVerdict>;
  /** The Kit page's row, measured now. */
  view(): Promise<TwgServiceView>;
}

export function twgWiringOf(deps: TwgWiringDeps): TwgWiring {
  const slot = twgSlotOf(deps.ccrcDir);
  const pin = TWG_MANIFEST.release;
  const platform = deps.platform ?? (() => ({ platform: process.platform, arch: process.arch }));
  /** The staging record, the recorded contract and the update policy as read: nothing writes any of them yet. */
  const staging = (): unknown => undefined;
  const contract = (): unknown => undefined;
  const policy = (): unknown => undefined;

  const kernel = (): TwgLinkKernel => {
    const reader = deps.isolation();
    const state = deps.fleetState();
    if (reader === undefined || state === undefined) return 'no-link';
    const link = reader.linkOf(state);
    return link.link === 'ready' ? linkKernel(link) : 'no-link';
  };
  const facts = async (link: TwgLinkKernel): Promise<TwgArmFacts> => ({
    host: twgHostOf(deps.mode, link),
    platform: platform(),
    binary: await readTwgBinary(slot, pin),
    contract: twgContractHolds(contract(), TWG_MANIFEST.ops),
    policy: twgPolicyOf(policy(), pin.version),
    stagingPassed: twgStagingPassed(staging(), TWG_MANIFEST.id),
  });

  return {
    slot, staging, platform,
    runner: makeTwgRunner({ slot, pin, host: { spawn, signals: osConstants.signals } }),
    signIn: makeTwgSignIn({ slot, pin, now: deps.now }),
    host: () => twgHostOf(deps.mode, kernel()),
    arm: async () => twgArmOf(await facts(kernel())),
    view: async () => {
      const link = kernel();
      const f = await facts(link);
      return {
        release: pin.version, binary: f.binary.kind, link: deps.mode === 'local' ? 'local' : link,
        platform: `${f.platform.platform}-${f.platform.arch}`, signIn: twgSignInRefusalOf(f), policy: f.policy.kind,
      };
    },
  };
}
