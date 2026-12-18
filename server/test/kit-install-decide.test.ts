// Kit W25, Task 7: `installActOf` (server/src/kit/installDecide.ts), the table of what Confirm and Decline may do. Each step-up arm
// has a case that goes red with that arm removed.
import { describe, it, expect } from 'vitest';
import { KIT_INSTALL_TTL_MS } from '../../shared/kitInstall.js';
import { installActOf, type InstallFacts } from '../src/kit/installDecide.js';
import { viewOf } from './kitInstallFixtures.js';

const FACTS: InstallFacts = { capKitInstall: true, sourceTrusted: null, layered: [] };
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

  it('a Decline pulls nothing, trusts nothing and takes no step-up, whatever the body and facts say', () => {
    expect(installActOf(viewOf(), 'decline', { revision: 1, trustSource: true }, NOW, { ...FACTS, layered: ['pkg-a@repo-a'] }))
      .toEqual({ ok: true, pull: false, trust: false, stepUp: false });
  });
});
