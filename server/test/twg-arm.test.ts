// Kit wave 23, Task 8 (plan docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md, Point 7): what arming `kit-gateway-cli` Live
// asks. Every cause on its own, every cause at once in order, and each unmeasured fact as its own cause (A10 as amended).
import { describe, expect, it } from 'vitest';
import { TWG_MANIFEST } from '../../shared/twgManifest.js';
import {
  TWG_ARM_CAUSE_TEXT, twgArmCauseTexts, twgArmOf, twgCallRefusalOf, twgHostOf, twgSignInRefusalOf, twgStagingPassed, type TwgArmFacts, type TwgCallFacts,
} from '../src/kit/twgArm.js';

const CLEAR: TwgArmFacts = {
  host: 'elsewhere', platform: { platform: 'linux', arch: 'x64' }, binary: { kind: 'placed' }, contract: { holds: true },
  policy: { kind: 'clear' }, stagingPassed: true, network: { kind: 'answered' },
};

describe('twgHostOf (ruling A10, mail 68045)', () => {
  it('local mode and a same kernel are here; unproven and forwarded are elsewhere; the rest is not measured', () => {
    for (const k of ['same', 'forwarded', 'unproven', 'unmeasured', 'no-link'] as const) expect(twgHostOf('local', k)).toBe('here');
    expect(twgHostOf('remote', 'same')).toBe('here');
    expect(twgHostOf('remote', 'unproven')).toBe('elsewhere');
    expect(twgHostOf('remote', 'forwarded')).toBe('elsewhere');
    expect(twgHostOf('remote', 'unmeasured')).toBe('unmeasured');
    expect(twgHostOf('remote', 'no-link')).toBe('unmeasured');
  });
});

describe('Live through each link kernel word (mail 68065: unproven must arm, or Live is never armable)', () => {
  const armWith = (mode: 'local' | 'remote', k: Parameters<typeof twgHostOf>[1]) => twgArmOf({ ...CLEAR, host: twgHostOf(mode, k) });
  it('a remote link reading unproven or forwarded arms; same and local refuse twg-sessions-here; unmeasured and no link refuse twg-host-unmeasured', () => {
    expect(armWith('remote', 'unproven')).toEqual({ kind: 'ok' });
    expect(armWith('remote', 'forwarded')).toEqual({ kind: 'ok' });
    expect(armWith('remote', 'same')).toEqual({ kind: 'refused', causes: ['twg-sessions-here'] });
    expect(armWith('local', 'unproven')).toEqual({ kind: 'refused', causes: ['twg-sessions-here'] });
    expect(armWith('remote', 'unmeasured')).toEqual({ kind: 'refused', causes: ['twg-host-unmeasured'] });
    expect(armWith('remote', 'no-link')).toEqual({ kind: 'refused', causes: ['twg-host-unmeasured'] });
  });
});

describe('twgSignInRefusalOf (A2, A10 as amended)', () => {
  const pre = { host: 'elsewhere' as const, platform: { platform: 'linux', arch: 'x64' }, stagingPassed: true };
  it('refuses sessions here, then unpassed staging, then another platform; an unmeasured host does not refuse it', () => {
    expect(twgSignInRefusalOf(pre)).toBeNull();
    expect(twgSignInRefusalOf({ ...pre, host: 'unmeasured' })).toBeNull();
    expect(twgSignInRefusalOf({ ...pre, host: 'here', stagingPassed: false })).toBe('twg-sessions-here');
    expect(twgSignInRefusalOf({ ...pre, stagingPassed: false, platform: { platform: 'darwin', arch: 'x64' } })).toBe('twg-staging-unpassed');
    expect(twgSignInRefusalOf({ ...pre, platform: { platform: 'linux', arch: 'arm64' } })).toBe('twg-platform-unsupported');
  });
});

describe('twgStagingPassed (ruling A2)', () => {
  const DIGEST = 'd'.repeat(64);
  const ok = { v: 1, manifest: TWG_MANIFEST.id, runDigest: DIGEST, verdict: 'passed', at: 1 };
  it('is true only for a passed record of the current manifest id and run digest', () => {
    const passed = (record: unknown) => twgStagingPassed(record, TWG_MANIFEST.id, DIGEST);
    expect(passed(ok)).toBe(true);
    expect(passed({ ...ok, manifest: 'twg-manifest-0' })).toBe(false);
    expect(passed({ ...ok, runDigest: 'e'.repeat(64) })).toBe(false);
    expect(passed({ ...ok, verdict: 'failed' })).toBe(false);
    expect(passed({ ...ok, v: 2 })).toBe(false);
    expect(passed({ ...ok, at: '1' })).toBe(false);
    for (const bad of [null, undefined, 'passed', [ok], 1]) expect(passed(bad)).toBe(false);
  });
  it('a caller with no digest of its own holds no pass, not even one that names none', () => {
    const { runDigest: _none, ...undigested } = ok;
    expect(twgStagingPassed(ok, TWG_MANIFEST.id, undefined)).toBe(false);
    expect(twgStagingPassed(undigested, TWG_MANIFEST.id, undefined)).toBe(false);
  });
});

describe('twgCallRefusalOf (PR B, slice 1)', () => {
  const clear: TwgCallFacts = { host: 'elsewhere', stagingPassed: true, policy: { kind: 'clear' } };
  it('refuses for the host, then the staging pass, then the policy', () => {
    expect(twgCallRefusalOf(clear)).toBeNull();
    expect(twgCallRefusalOf({ host: 'here', stagingPassed: false, policy: { kind: 'refuse' } })).toBe('twg-sessions-here');
    expect(twgCallRefusalOf({ host: 'elsewhere', stagingPassed: false, policy: { kind: 'refuse' } })).toBe('twg-staging-unpassed');
    expect(twgCallRefusalOf({ ...clear, policy: { kind: 'refuse' } })).toBe('twg-upgrade-required');
  });
  it('an unmeasured host, an unmeasured policy and a warning refuse nothing; no facts at all are no measured pass', () => {
    expect(twgCallRefusalOf({ ...clear, host: 'unmeasured' })).toBeNull();
    for (const kind of ['unmeasured', 'warn'] as const) expect(twgCallRefusalOf({ ...clear, policy: { kind } }), kind).toBeNull();
    expect(twgCallRefusalOf(undefined)).toBe('twg-staging-unpassed');
  });
});

describe('twgArmOf', () => {
  it('is ok only when every fact clears', () => {
    expect(twgArmOf(CLEAR)).toEqual({ kind: 'ok' });
    expect(twgArmOf({ ...CLEAR, policy: { kind: 'warn' } })).toEqual({ kind: 'ok' });
  });

  it('names each cause on its own', () => {
    const one = (f: Partial<TwgArmFacts>) => twgArmOf({ ...CLEAR, ...f });
    expect(one({ host: 'here' })).toEqual({ kind: 'refused', causes: ['twg-sessions-here'] });
    expect(one({ host: 'unmeasured' })).toEqual({ kind: 'refused', causes: ['twg-host-unmeasured'] });
    expect(one({ platform: { platform: 'darwin', arch: 'x64' } })).toEqual({ kind: 'refused', causes: ['twg-platform-unsupported'] });
    expect(one({ platform: { platform: 'linux', arch: 'arm64' } })).toEqual({ kind: 'refused', causes: ['twg-platform-unsupported'] });
    expect(one({ binary: { kind: 'unplaced' } })).toEqual({ kind: 'refused', causes: ['twg-binary-unplaced'] });
    expect(one({ binary: { kind: 'mismatch' } })).toEqual({ kind: 'refused', causes: ['twg-binary-mismatch'] });
    expect(one({ binary: { kind: 'unmeasured' } })).toEqual({ kind: 'refused', causes: ['twg-binary-unmeasured'] });
    expect(one({ contract: { holds: false } })).toEqual({ kind: 'refused', causes: ['twg-contract-missing'] });
    expect(one({ contract: { holds: 'unmeasured' } })).toEqual({ kind: 'refused', causes: ['twg-contract-unmeasured'] });
    expect(one({ policy: { kind: 'refuse' } })).toEqual({ kind: 'refused', causes: ['twg-upgrade-required'] });
    expect(one({ policy: { kind: 'unmeasured' } })).toEqual({ kind: 'refused', causes: ['twg-policy-unmeasured'] });
    expect(one({ stagingPassed: false })).toEqual({ kind: 'refused', causes: ['twg-staging-unpassed'] });
    expect(one({ network: { kind: 'unmeasured' } })).toEqual({ kind: 'refused', causes: ['twg-network-unmeasured'] });
    expect(one({ network: { kind: 'unreachable', hosts: ['a.example'] } })).toEqual({ kind: 'refused', causes: ['twg-network-unreachable'], hosts: ['a.example'] });
  });

  it('says nothing of the network without a pass, and names each host that did not answer in the sentence of that cause alone', () => {
    for (const network of [{ kind: 'unmeasured' }, { kind: 'unreachable', hosts: ['a.example'] }] as const) {
      expect(twgArmOf({ ...CLEAR, stagingPassed: false, network })).toEqual({ kind: 'refused', causes: ['twg-staging-unpassed'] });
    }
    const v = twgArmOf({ ...CLEAR, policy: { kind: 'refuse' }, network: { kind: 'unreachable', hosts: ['a.example', 'b.example'] } });
    expect(v.kind === 'refused' && twgArmCauseTexts(v)).toEqual([TWG_ARM_CAUSE_TEXT['twg-upgrade-required'], `${TWG_ARM_CAUSE_TEXT['twg-network-unreachable']} (a.example, b.example)`]);
  });

  it('names every cause that stands, in order', () => {
    expect(twgArmOf({ host: 'unmeasured', platform: { platform: 'darwin', arch: 'arm64' }, binary: { kind: 'unplaced' },
      contract: { holds: 'unmeasured' }, policy: { kind: 'unmeasured' }, stagingPassed: false, network: { kind: 'unmeasured' } })).toEqual({ kind: 'refused', causes: [
      'twg-host-unmeasured', 'twg-platform-unsupported', 'twg-binary-unplaced', 'twg-contract-unmeasured', 'twg-policy-unmeasured',
      'twg-staging-unpassed'] });
  });

  it('a server with no staging record refuses Live', () => {
    expect(twgArmOf({ ...CLEAR, stagingPassed: twgStagingPassed(undefined, TWG_MANIFEST.id, 'd'.repeat(64)) }))
      .toMatchObject({ kind: 'refused' });
  });

  it('has a sentence for every cause', () => {
    for (const t of Object.values(TWG_ARM_CAUSE_TEXT)) expect(t.length).toBeGreaterThan(10);
  });
});
