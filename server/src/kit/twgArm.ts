// L1 policy, context C12 (Kit): what arming the `kit-gateway-cli` row Live asks (Kit wave 23, Task 8; plan
// docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md, Point 7, rulings A2 and A10 as amended by mail 68045). Pure: every fact
// arrives measured; nothing reads a file, the link or the clock here.
//
// Live is refused while any cause stands, and the answer names every cause, in a fixed order: where sessions run, the platform,
// the binary, the recorded contract, the update policy, then the staging acceptance. Two conditions are never one cause: a
// fact that could not be measured has its own word, never the word of the fact it would have shown.

/** The link's kernel reading, as the isolation word's `linkKernel` answers it, or `no-link` when no agent link is ready. Read
 *  structurally so this policy imports no other context. */
export type TwgLinkKernel = 'same' | 'forwarded' | 'unproven' | 'unmeasured' | 'no-link';

/** Where the fleet's sessions run, as far as the twg row is concerned: on this host, measured not on it, or not measured. */
export type TwgHost = 'here' | 'elsewhere' | 'unmeasured';

/** Where sessions run (ruling A10, read from the link kernel by the coordinator's ruling, mail 68065, departure
 *  twg-host-reads-link-kernel): local mode runs them here; a remote-mode link whose kernel is `same` runs them here; `unproven` (a
 *  peer on an address that is not this box's) and `forwarded` (a local socket whose machine and boot digests both differ) are
 *  `elsewhere`; anything else is not measured. `elsewhere` means exactly "the agent is not on this box's addresses". It is NOT a
 *  proof of another host or a separate kernel: the isolation word proves no other kernel (its ruling F1), and this reads
 *  `linkKernel` without changing it. */
export function twgHostOf(mode: 'local' | 'remote', kernel: TwgLinkKernel): TwgHost {
  if (mode === 'local' || kernel === 'same') return 'here';
  if (kernel === 'unproven' || kernel === 'forwarded') return 'elsewhere';
  return 'unmeasured';
}

/** The staging record the test box's acceptance leaves: its verdict for one manifest id under one set of run rules
 *  (`twgPolicy.ts#twgRunDigestOf`). */
export interface TwgStagingRecord { v: 1; manifest: string; runDigest: string; verdict: 'passed' | 'failed'; at: number }

/** True only for a record of this shape whose verdict is `passed` for the CURRENT manifest id (ruling A2) and the CURRENT run
 *  digest. The sign-in door, a call and `twgArmOf` read this one fact; an absent, unreadable, older or failed record is not passed,
 *  nor is one that names no digest, and a caller that has no digest of its own holds no pass. */
export function twgStagingPassed(record: unknown, manifestId: string, runDigest: string | undefined): boolean {
  if (typeof record !== 'object' || record === null || Array.isArray(record) || runDigest === undefined) return false;
  const r = record as Record<string, unknown>;
  return r['v'] === 1 && r['manifest'] === manifestId && r['runDigest'] === runDigest && r['verdict'] === 'passed' && typeof r['at'] === 'number';
}

export type TwgArmCause =
  | 'twg-sessions-here' | 'twg-host-unmeasured' | 'twg-platform-unsupported'
  | 'twg-binary-unplaced' | 'twg-binary-mismatch' | 'twg-binary-unmeasured'
  | 'twg-contract-missing' | 'twg-contract-unmeasured'
  | 'twg-upgrade-required' | 'twg-policy-unmeasured'
  | 'twg-staging-unpassed'
  | 'twg-network-unreachable' | 'twg-network-unmeasured';

/** Whether this server reached the hosts the standing pass used (`twgNetwork.ts#twgNetworkOf`), with the ones that did not answer. */
export type TwgNetworkFact = { kind: 'answered' | 'unmeasured' } | { kind: 'unreachable'; hosts: readonly string[] };

export interface TwgArmFacts {
  host: TwgHost;
  /** The server process's own platform and architecture, read at run time (A8 as amended). */
  platform: { platform: string; arch: string };
  /** The pinned binary's state (`twgBinary.ts#readTwgBinary`, read structurally). */
  binary: { kind: 'placed' | 'unplaced' | 'mismatch' | 'unmeasured' };
  /** Whether the recorded contract holds every manifest path (`twgOutcome.ts#twgContractHolds`). */
  contract: { holds: true } | { holds: false } | { holds: 'unmeasured' };
  /** The release's update policy (`twgOutcome.ts#twgPolicyOf`). */
  policy: { kind: 'unmeasured' | 'clear' | 'warn' | 'refuse' };
  /** `twgStagingPassed` over the staging record. */
  stagingPassed: boolean;
  network: TwgNetworkFact;
}

/** `hosts`: the ones that did not answer, beside `twg-network-unreachable` alone. */
export type TwgArmVerdict = { kind: 'ok' } | { kind: 'refused'; causes: readonly TwgArmCause[]; hosts?: readonly string[] };

/** The arm verdict: every cause that stands, in the order above, or ok. */
export function twgArmOf(f: TwgArmFacts): TwgArmVerdict {
  const causes: TwgArmCause[] = [];
  if (f.host === 'here') causes.push('twg-sessions-here');
  else if (f.host === 'unmeasured') causes.push('twg-host-unmeasured');
  if (f.platform.platform !== 'linux' || f.platform.arch !== 'x64') causes.push('twg-platform-unsupported');
  if (f.binary.kind === 'unplaced') causes.push('twg-binary-unplaced');
  else if (f.binary.kind === 'mismatch') causes.push('twg-binary-mismatch');
  else if (f.binary.kind === 'unmeasured') causes.push('twg-binary-unmeasured');
  if (f.contract.holds === false) causes.push('twg-contract-missing');
  else if (f.contract.holds === 'unmeasured') causes.push('twg-contract-unmeasured');
  if (f.policy.kind === 'refuse') causes.push('twg-upgrade-required');
  else if (f.policy.kind === 'unmeasured') causes.push('twg-policy-unmeasured');
  // The network is a pass's own, so without one there is nothing to say of it.
  if (!f.stagingPassed) causes.push('twg-staging-unpassed');
  else if (f.network.kind === 'unmeasured') causes.push('twg-network-unmeasured');
  else if (f.network.kind === 'unreachable') return { kind: 'refused', causes: [...causes, 'twg-network-unreachable'], hosts: f.network.hosts };
  return causes.length === 0 ? { kind: 'ok' } : { kind: 'refused', causes };
}

/** What the sign-in door refuses before any process runs, or null: sessions on this host (A10; an unmeasured host does not refuse
 *  it, mail 68045), then no passed staging for the current manifest (A2), then a platform the pinned build is not for. */
export function twgSignInRefusalOf(f: Pick<TwgArmFacts, 'host' | 'platform' | 'stagingPassed'>):
  'twg-sessions-here' | 'twg-staging-unpassed' | 'twg-platform-unsupported' | null {
  if (f.host === 'here') return 'twg-sessions-here';
  if (!f.stagingPassed) return 'twg-staging-unpassed';
  if (f.platform.platform !== 'linux' || f.platform.arch !== 'x64') return 'twg-platform-unsupported';
  return null;
}

/** What is read again at every call, once the row is Live or in Shadow. */
export type TwgCallFacts = Pick<TwgArmFacts, 'host' | 'policy' | 'stagingPassed'>;

/** What a session's call is refused for when it runs, or null, in the order of the spec's table (§7.1): sessions on this host, then no
 *  passed staging, then a policy that refuses the pin. A host or a policy that is not measured refuses no call: only a fact that was
 *  read does. A caller that hands over no facts has no measured pass, so its calls are refused for that. */
export function twgCallRefusalOf(f: TwgCallFacts | undefined): 'twg-sessions-here' | 'twg-staging-unpassed' | 'twg-upgrade-required' | null {
  if (f?.host === 'here') return 'twg-sessions-here';
  if (f === undefined || !f.stagingPassed) return 'twg-staging-unpassed';
  return f.policy.kind === 'refuse' ? 'twg-upgrade-required' : null;
}

/** The sentence each cause is shown with on the Shadow lanes card: what stands, and what clears it. */
export const TWG_ARM_CAUSE_TEXT: Readonly<Record<TwgArmCause, string>> = {
  'twg-sessions-here': 'sessions run on the server\'s own host, so the signed-in Atlassian files would be readable by them',
  'twg-host-unmeasured': 'where the fleet\'s sessions run could not be measured from the agent link',
  'twg-platform-unsupported': 'the pinned twg build is for Linux on x64 only, and this server is not',
  'twg-binary-unplaced': 'the pinned twg build is not placed on the server yet',
  'twg-binary-mismatch': 'the twg build on the server is not the pinned one',
  'twg-binary-unmeasured': 'the twg build on the server could not be checked',
  'twg-contract-missing': 'the pinned release no longer holds every allowed operation',
  'twg-contract-unmeasured': 'the pinned release\'s commands have not been recorded on the test box',
  'twg-upgrade-required': 'Atlassian\'s update policy refuses the pinned release',
  'twg-policy-unmeasured': 'Atlassian\'s update policy could not be read',
  'twg-staging-unpassed': 'the staging acceptance has not passed for this manifest',
  'twg-network-unreachable': 'the server cannot reach every Atlassian host the staging run used',
  'twg-network-unmeasured': 'the server has not tried the Atlassian hosts of this staging pass; Check on the Kit page does',
};
/** Every cause's sentence, in the verdict's order, with the hosts that did not answer named in theirs. */
export const twgArmCauseTexts = (v: TwgArmVerdict & { kind: 'refused' }): string[] =>
  v.causes.map((c) => (c === 'twg-network-unreachable' && v.hosts !== undefined ? `${TWG_ARM_CAUSE_TEXT[c]} (${v.hosts.join(', ')})` : TWG_ARM_CAUSE_TEXT[c]));
