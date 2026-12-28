// Kit W25, Task 7: `installActOf` (server/src/kit/installDecide.ts), the table of what Confirm and Decline may do. Each step-up arm
// has a case that goes red with that arm removed.
import { describe, it, expect } from 'vitest';
import { KIT_INSTALL_TTL_MS } from '../../shared/kitInstall.js';
import { checkMatchesSource, flowNamedOf, installActOf, installStartRefusalOf, placedMatchesCheck, releaseAnswerOf, sourceNameTakenOf, type InstallFacts } from '../src/kit/installDecide.js';
import { VERSION, checkOf, idOf, viewOf } from './kitInstallFixtures.js';

const FACTS: InstallFacts = { capKitInstall: true, sourceTrusted: null, layered: [], flowNamed: [] };
const BODY = { revision: 1, trustSource: false };
const NOW = 2_000;

describe('installActOf: refusals', () => {
  it.each([
    ['fetching', 'not-checked'], ['refused', 'not-checked'], ['stored', 'not-checked'], ['declined', 'not-checked'],
    ['placing', 'busy'], ['expired', 'expired'],
  ] as const)('a %s install is refused %s, for both acts', (state, refusal) => {
    for (const act of ['confirm', 'decline'] as const) {
      expect(installActOf(viewOf({ state }), act, BODY, NOW, FACTS)).toEqual({ ok: false, refusal });
    }
  });

  it('refuses expired past the TTL from the start, in both open states, before anything else', () => {
    for (const state of ['checked', 'delivery-failed'] as const) {
      const v = viewOf({ state, at: 0 });
      expect(installActOf(v, 'confirm', { revision: 99, trustSource: false }, KIT_INSTALL_TTL_MS, { ...FACTS, capKitInstall: false })).toEqual({ ok: false, refusal: 'expired' });
      expect(installActOf(v, 'confirm', BODY, KIT_INSTALL_TTL_MS - 1, FACTS).ok).toBe(true);
    }
  });

  it('refuses a stale revision, ahead of a fleet that is not ready', () => {
    expect(installActOf(viewOf(), 'confirm', { revision: 0, trustSource: false }, NOW, { ...FACTS, capKitInstall: false })).toEqual({ ok: false, refusal: 'stale-revision' });
    expect(installActOf(viewOf(), 'decline', { revision: 0, trustSource: false }, NOW, FACTS)).toEqual({ ok: false, refusal: 'stale-revision' });
  });

  it('refuses a Confirm with no kit-install-v1 as fleet-not-ready, and a Decline never asks the fleet', () => {
    expect(installActOf(viewOf(), 'confirm', BODY, NOW, { ...FACTS, capKitInstall: false })).toEqual({ ok: false, refusal: 'fleet-not-ready' });
    expect(installActOf(viewOf(), 'decline', BODY, NOW, { ...FACTS, capKitInstall: false }).ok).toBe(true);
  });
});

describe('installActOf: accepted acts and the step-up', () => {
  it('accepts a Confirm from checked and from delivery-failed (Decision 12)', () => {
    for (const state of ['checked', 'delivery-failed'] as const) {
      expect(installActOf(viewOf({ state }), 'confirm', BODY, NOW, FACTS)).toEqual({ ok: true, pull: true, trust: false, stepUp: false });
    }
  });

  it('a first install that no layer names takes no step-up', () => {
    expect(installActOf(viewOf(), 'confirm', BODY, NOW, FACTS)).toMatchObject({ stepUp: false });
  });

  it('trusting the source takes the step-up and sets trust', () => {
    expect(installActOf(viewOf(), 'confirm', { revision: 1, trustSource: true }, NOW, FACTS)).toEqual({ ok: true, pull: true, trust: true, stepUp: true });
  });

  it('a package a layer already names takes the step-up with no trust', () => {
    expect(installActOf(viewOf(), 'confirm', BODY, NOW, { ...FACTS, layered: ['pkg-a@repo-a'] })).toEqual({ ok: true, pull: true, trust: false, stepUp: true });
  });

  it('a package a programme\'s flow already draws on takes the step-up with no trust asked (an update moves every such programme)', () => {
    expect(installActOf(viewOf(), 'confirm', BODY, NOW, { ...FACTS, flowNamed: ['pkg-a@repo-a'] })).toEqual({ ok: true, pull: true, trust: false, stepUp: true });
  });

  it('a Decline pulls nothing, trusts nothing and takes no step-up, whatever the body and facts say', () => {
    expect(installActOf(viewOf(), 'decline', { revision: 1, trustSource: true }, NOW, { ...FACTS, layered: ['pkg-a@repo-a'] }))
      .toEqual({ ok: true, pull: false, trust: false, stepUp: false });
  });
});

describe('installStartRefusalOf (D-9971): the start door\'s decision, in L1', () => {
  const read = (packages: number, seededAt: number | null) => ({ kind: 'read' as const, value: { packages: { size: packages }, seededAt } });
  it('an unreadable store is store-unreadable, with its detail, before anything else', () => {
    expect(installStartRefusalOf({ kind: 'unreadable', detail: 'kit_sources row x' })).toEqual({ refusal: 'store-unreadable', detail: 'kit_sources row x' });
  });
  it('an unseeded store is seed-first; a recorded seed, or any package row, is seeded (the one reading, `seededOf`)', () => {
    expect(installStartRefusalOf(read(0, null))).toEqual({ refusal: 'seed-first', detail: 'apply the seed before installing a package' });
    expect(installStartRefusalOf(read(0, 5))).toBeNull();
    expect(installStartRefusalOf(read(2, null))).toBeNull();
  });
});

describe('sourceNameTakenOf (plan Decision 3)', () => {
  const check = { name: 'repo-a', location: 'owner-a/repo-a' };
  it('is false for no row and for the same github location, true for another location or another kind', () => {
    expect(sourceNameTakenOf(check, undefined)).toBe(false);
    expect(sourceNameTakenOf(check, { kind: 'github', location: 'owner-a/repo-a' })).toBe(false);
    expect(sourceNameTakenOf(check, { kind: 'github', location: 'owner-b/repo-b' })).toBe(true);
    expect(sourceNameTakenOf(check, { kind: 'git', location: 'owner-a/repo-a' })).toBe(true);
  });
  it('I2: the same repository in another letter case is not taken, either way round; another kind or repository still is', () => {
    expect(sourceNameTakenOf(check, { kind: 'github', location: 'Owner-A/Repo-A' })).toBe(false);
    expect(sourceNameTakenOf({ name: 'repo-a', location: 'Owner-A/REPO-A' }, { kind: 'github', location: 'owner-a/repo-a' })).toBe(false);
    expect(sourceNameTakenOf(check, { kind: 'git', location: 'Owner-A/Repo-A' })).toBe(true);
    expect(sourceNameTakenOf(check, { kind: 'github', location: 'Owner-B/Repo-A' })).toBe(true);
  });
});

describe('checkMatchesSource (final review I3)', () => {
  const REPO = { kind: 'repo', repo: 'owner-a/repo-a', path: null, ref: null } as const;
  const PLUGIN = { kind: 'marketplace-plugin', repo: 'owner-a/repo-a', plugin: 'pkg-a', ref: null } as const;
  const MARKET = { kind: 'marketplace', repo: 'owner-a/repo-a', ref: null } as const;
  const withWrapped = (c: ReturnType<typeof checkOf>) => ({ ...c, packages: c.packages.map((p) => ({ ...p, wrapped: true })) });

  it('every kind accepts the check of what it asked for, the repository in any letter case', () => {
    expect(checkMatchesSource(checkOf(), REPO)).toEqual({ ok: true });
    expect(checkMatchesSource(checkOf(), PLUGIN)).toEqual({ ok: true });
    expect(checkMatchesSource(checkOf({ plugins: ['pkg-a', 'pkg-b'] }), MARKET)).toEqual({ ok: true });
    expect(checkMatchesSource(withWrapped(checkOf()), REPO)).toEqual({ ok: true });
    expect(checkMatchesSource(checkOf(), { ...REPO, repo: 'OWNER-A/Repo-A' })).toEqual({ ok: true });
  });

  it('location arm: another repository is refused, for every kind', () => {
    for (const asked of [REPO, PLUGIN, MARKET]) {
      expect(checkMatchesSource(checkOf(), { ...asked, repo: 'owner-b/repo-b' })).toMatchObject({ ok: false, detail: expect.stringContaining('another repository') });
    }
  });

  it('plugin arm: exactly the requested plugin, never another, two, or a wrapped skill', () => {
    expect(checkMatchesSource(checkOf({ plugins: ['pkg-z'] }), PLUGIN).ok).toBe(false);
    expect(checkMatchesSource(checkOf({ plugins: ['pkg-a', 'pkg-z'] }), PLUGIN).ok).toBe(false);
    expect(checkMatchesSource(withWrapped(checkOf()), PLUGIN).ok).toBe(false);
  });

  it('repo arm: exactly one package', () => {
    expect(checkMatchesSource(checkOf({ plugins: ['pkg-a', 'pkg-b'] }), REPO).ok).toBe(false);
    expect(checkMatchesSource({ ...checkOf(), packages: [] }, REPO).ok).toBe(false);
  });

  it('marketplace arm: at least one plugin and no wrapped skill', () => {
    expect(checkMatchesSource({ ...checkOf(), packages: [] }, MARKET).ok).toBe(false);
    expect(checkMatchesSource(withWrapped(checkOf()), MARKET).ok).toBe(false);
  });
});

describe('flowNamedOf', () => {
  const layers = [{ packages: ['pkg-a@repo-a'], needs: [{ package: 'pkg-b', source: null }, { package: 'pkg-c', source: 'repo-a' }] }];
  it('names an install package a layer holds as met, or a need names by plugin or by exact name', () => {
    expect(flowNamedOf(layers, ['pkg-a@repo-a', 'pkg-b@repo-a', 'pkg-c@repo-a', 'pkg-c@repo-z', 'pkg-d@repo-a']))
      .toEqual(['pkg-a@repo-a', 'pkg-b@repo-a', 'pkg-c@repo-a']);
    expect(flowNamedOf([], ['pkg-a@repo-a'])).toEqual([]);
  });
});

describe('placedMatchesCheck (the delivery rule, M1)', () => {
  const check = checkOf({ plugins: ['pkg-a', 'pkg-b'] });
  const placed = (names: string[], version = VERSION) => names.map((name) => ({ name, version }));
  it('is true for exactly the checked names at the commit\'s twelve hex, in any order', () => {
    expect(placedMatchesCheck(placed(['pkg-b@repo-a', 'pkg-a@repo-a']), check)).toBe(true);
  });
  it('is false for a missing name, an extra name, another name and another version', () => {
    expect(placedMatchesCheck(placed(['pkg-a@repo-a']), check)).toBe(false);
    expect(placedMatchesCheck(placed(['pkg-a@repo-a', 'pkg-b@repo-a', 'pkg-c@repo-a']), check)).toBe(false);
    expect(placedMatchesCheck(placed(['pkg-a@repo-a', 'pkg-z@repo-a']), check)).toBe(false);
    expect(placedMatchesCheck(placed(['pkg-a@repo-a', 'pkg-b@repo-a'], 'dddddddddddd'), check)).toBe(false);
  });
});

describe('releaseAnswerOf (M2)', () => {
  const ID = idOf(1);
  it('reads the box\'s three outcomes for this request', () => {
    for (const outcome of ['done', 'absent', 'mismatch'] as const) expect(releaseAnswerOf({ t: 'kit.acted', installId: ID, act: 'release', outcome }, ID)).toBe(outcome);
  });
  it('never reads another frame, install or act as a mismatch', () => {
    expect(releaseAnswerOf({ t: 'kit.state' }, ID)).toBe('wrong-frame');
    expect(releaseAnswerOf({ t: 'kit.acted', installId: idOf(2), act: 'release', outcome: 'mismatch' }, ID)).toBe('wrong-install');
    expect(releaseAnswerOf({ t: 'kit.acted', installId: ID, act: 'drop', outcome: 'mismatch' }, ID)).toBe('wrong-act');
  });
});
