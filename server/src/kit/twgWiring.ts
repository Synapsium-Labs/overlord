// L4 delivery, context C12 (Kit): the twg arm's composition, its parts built once per server (Kit wave 23, Task 7; plan
// docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md, Points 2, 4 and 7; PR B, spec 2026-12-23-kit-twg-test-box-design.md, sections
// 3 and 7), so `buildServer` holds one value and every consumer reads the same slot, pin and facts: the gateway's runner and its
// facts at each call, the console doors, the Kit page's row, the watcher's policy read, and the Live arm of the `kit-gateway-cli`
// row. It decides nothing: `twgArm.ts` and `twgOutcome.ts` (L1) read the facts gathered here.
//
// NOTHING RUNS WHEN IT IS BUILT. No file is read, no directory made and no process started until a door, a call or a tick asks.
//
// WHAT IS NOT RECORDED IS SAID, NEVER ASSUMED: the staging record and the recorded contract are written by PR B's later slices, so
// until then each reads as absent here and the arm refuses Live for each by its own cause.
//
// WHAT LEAVES THIS SERVER goes through the one `fetch` handed in, to the two pinned addresses: the binary's (Place binary) and the
// update policy's (once a day, only while the pinned binary stands).
import { spawn } from 'node:child_process';
import { constants as osConstants } from 'node:os';
import type { TwgServiceView } from '../../../shared/kit.js';
import { TWG_MANIFEST, type TwgRelease } from '../../../shared/twgManifest.js';
import type { CoordStore } from '../coord/store.js';
import type { IsolationReader } from '../isolationFacts.js';
import { linkKernel } from '../isolationWord.js';
import type { NoticeSink } from '../notice.js';
import { KIT_PAGE_PATH } from './oauthRoutes.js';
import {
  twgArmOf, twgHostOf, twgSignInRefusalOf, twgStagingPassed, type TwgArmFacts, type TwgArmVerdict, type TwgCallFacts, type TwgHost,
  type TwgLinkKernel,
} from './twgArm.js';
import { placeTwgBinary, readTwgBinary, twgSlotOf, type TwgPlaceResult } from './twgBinary.js';
import {
  TWG_POLICY_RETRY_MS, twgContractHolds, twgPolicyDue, twgPolicyNotice, twgPolicyOf, twgPolicyRead, twgPolicyRecordOf, type TwgPolicy,
  type TwgPolicyRecord,
} from './twgOutcome.js';
import { twgRunDigestOf, type twgExecOf } from './twgPolicy.js';
import type { TwgRecordKind, TwgRecords } from './twgRecords.js';
import { readTwgPolicyFile } from './twgRelease.js';
import { makeTwgRunner, type TwgHeldRunner } from './twgRunner.js';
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
  /** The pinned release when absent. */
  readonly release?: TwgRelease;
  /** The global fetch when absent. */
  readonly fetch?: typeof globalThis.fetch;
  /** The binary's check: `readTwgBinary` when absent. */
  readonly readBinary?: typeof readTwgBinary;
  /** The one builder of every command, for the runner, the sign-in and the run digest alike: `twgExecOf` when absent. */
  readonly exec?: typeof twgExecOf;
  /** What is kept between restarts. Absent (no coordination store): every record reads as absent, and the last policy read is held in
   *  memory alone. */
  readonly records?: TwgRecords;
  /** Tells the operator once per key. It never throws. Absent: nobody is told. */
  readonly notice?: (n: { dedupeKey: string; title: string; body: string }) => void;
}

export interface TwgWiring {
  readonly slot: string;
  readonly runner: TwgHeldRunner;
  readonly signIn: TwgSignIn;
  readonly host: () => TwgHost;
  /** The staging record's value, or undefined when there is none or it could not be read. */
  readonly staging: () => unknown;
  readonly platform: () => { platform: string; arch: string };
  /** The run rules this server has now; a staging pass counts only under it. */
  readonly runDigest: string;
  /** Fetches and places the pinned build. One at a time: a second asker gets the first one's answer. */
  readonly place: () => Promise<TwgPlaceResult>;
  /** The watcher's look: reads the update policy when it is due and the pinned binary stands. One at a time is its caller's to keep:
   *  the watcher's `twgPolicy` lane does. */
  readonly policyTick: () => Promise<void>;
  /** What stands at the moment of a call. Two rows read, no file. */
  readonly callFacts: () => TwgCallFacts;
  /** What Live on the `kit-gateway-cli` row asks, measured now. */
  arm(): Promise<TwgArmVerdict>;
  /** The Kit page's row, measured now. */
  view(): Promise<TwgServiceView>;
}

/** `TwgWiringDeps.notice` over the server's one notice sink: a push that opens the Kit page, sent once per key while the feed keeps
 *  its row (its newest 2000), a restart included. After that a minimum can be told of again, when Atlassian moves away from it and
 *  back or the kept policy record is lost. A store that cannot say whether it was sent does not hold it back: a repeat beats silence. */
export function twgNoticeOf(coord: Pick<CoordStore, 'hasNotice'> | undefined, sink: NoticeSink): NonNullable<TwgWiringDeps['notice']> {
  return ({ dedupeKey, title, body }) => {
    let told = false;
    try { told = coord?.hasNotice('coord', '', dedupeKey) === true; } catch { /* sent below */ }
    if (told) return;
    sink({ kind: 'coord', sessionId: '', runId: null, title, body }, 'push', { tag: 'twg-policy', dedupeKey, url: KIT_PAGE_PATH, lane: 'twg' });
  };
}

export function twgWiringOf(deps: TwgWiringDeps): TwgWiring {
  const slot = twgSlotOf(deps.ccrcDir);
  const pin: TwgRelease = deps.release ?? TWG_MANIFEST.release;
  const platform = deps.platform ?? (() => ({ platform: process.platform, arch: process.arch }));
  const readBinary = deps.readBinary ?? readTwgBinary;
  const fetching = deps.fetch === undefined ? {} : { fetch: deps.fetch };
  const building = deps.exec === undefined ? {} : { exec: deps.exec };
  const runDigest = twgRunDigestOf(deps.exec);
  const runner = makeTwgRunner({ slot, pin, host: { spawn, signals: osConstants.signals }, readBinary, ...building });

  const recorded = (kind: TwgRecordKind): unknown => {
    const r = deps.records?.read(kind);
    return r?.kind === 'read' ? r.value : undefined;
  };
  const staging = (): unknown => recorded('staging');
  const stagingPassed = (): boolean => twgStagingPassed(staging(), TWG_MANIFEST.id, runDigest);

  /** The last policy read this process made: a record that could not be kept is still not read again at every tick. */
  let lastRead: TwgPolicyRecord | null = null;
  const policyRecord = (): TwgPolicyRecord | null => lastRead ?? twgPolicyRecordOf(recorded('policy'));
  const policy = (): TwgPolicy => twgPolicyOf(policyRecord(), pin.version);

  const kernel = (): TwgLinkKernel => {
    const reader = deps.isolation();
    const state = deps.fleetState();
    if (reader === undefined || state === undefined) return 'no-link';
    const link = reader.linkOf(state);
    return link.link === 'ready' ? linkKernel(link) : 'no-link';
  };
  const host = (): TwgHost => twgHostOf(deps.mode, kernel());
  const facts = async (link: TwgLinkKernel): Promise<TwgArmFacts & { policy: TwgPolicy }> => ({
    host: twgHostOf(deps.mode, link),
    platform: platform(),
    binary: await readBinary(slot, pin),
    contract: twgContractHolds(recorded('contract'), TWG_MANIFEST.ops, { version: pin.version, sha256: pin.sha256, manifest: TWG_MANIFEST.id }),
    policy: policy(),
    stagingPassed: stagingPassed(),
  });

  /** When a file that is there but not the pin's was last checked for a policy read: the check hashes the whole build, so it is not
   *  repeated at every tick. */
  let notPinnedAt: number | null = null;
  let placing: Promise<TwgPlaceResult> | null = null;
  const placeOnce = async (): Promise<TwgPlaceResult> => {
    try {
      return await placeTwgBinary(slot, pin, pin.addresses.binary, { ...fetching, ...platform() });
    } finally {
      runner.forget();
      notPinnedAt = null;
      placing = null;
    }
  };

  const policyTick = async (): Promise<void> => {
    const last = policyRecord();
    const now = deps.now();
    if (!twgPolicyDue(last, now)) return;
    if (notPinnedAt !== null && now >= notPinnedAt && now - notPinnedAt < TWG_POLICY_RETRY_MS) return;
    const binary = await readBinary(slot, pin);
    notPinnedAt = binary.kind === 'mismatch' || binary.kind === 'unmeasured' ? now : null;
    if (binary.kind !== 'placed') return;
    const file = await readTwgPolicyFile(pin.addresses.policy, fetching);
    if (!file.ok) console.warn(`ccrc-server: twg: the update policy was not read (${file.why})`);
    const { record, tell } = twgPolicyRead(last, file.ok ? file.manifest : undefined, pin.version, now);
    lastRead = record;
    // Told before it is kept: a stop between the two repeats the notice, which its key holds back, and never loses it.
    if (tell !== null) deps.notice?.(twgPolicyNotice(tell, pin.version));
    deps.records?.write('policy', record);
  };

  return {
    slot, staging, platform, runDigest, runner, host, policyTick,
    signIn: makeTwgSignIn({ slot, pin, now: deps.now, ...building }),
    place: () => (placing ??= placeOnce()),
    callFacts: () => ({ host: host(), stagingPassed: stagingPassed(), policy: policy() }),
    arm: async () => twgArmOf(await facts(kernel())),
    view: async () => {
      const link = kernel();
      const f = await facts(link);
      return {
        release: pin.version, binary: f.binary.kind, link: deps.mode === 'local' ? 'local' : link,
        platform: `${f.platform.platform}-${f.platform.arch}`, signIn: twgSignInRefusalOf(f), policy: f.policy.kind,
        ...('minimum' in f.policy ? { minimum: f.policy.minimum } : {}),
      };
    },
  };
}
