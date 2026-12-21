// D-9773: the expiry lane never expires the archived workspace of a session that is still the bound coordinator of a
// programme that has not ended. The L1 half: the store's reading (`programme-bound`, last of the store's conjuncts), the
// verdict's order (after the instant, so the lane still learns it and the hold speaks only once it bites), when the lane
// tells it (`boundHoldToTell`, once per archive) and when its item already stands (`boundHoldItemStands`, one per
// programme and archive). The lane and the executor are pinned in `archived-expiry-lane.test.ts` and
// `expire-archived.test.ts`.
import { describe, it, expect } from 'vitest';
import {
  archivedExpiryEntry, archivedExpiryStoreSkip, archivedExpiryVerdict, boundHoldItemOf, boundHoldItemStands, boundHoldToTell,
  type ArchivedExpiryInput,
} from '../src/archivedExpiry.js';

const CLEAR = { ok: true as const, openWorker: false, openClaimant: false, reviewing: false };
const base: ArchivedExpiryInput = {
  sessionId: 'demo-coord', workspace: 'ws/coord', archivedAt: 1_789_000_000, child: { kind: 'none' }, identityMeasured: true,
  held: null, store: { ...CLEAR, boundProgramme: 'lifecycle' }, expiresAt: 1_789_604_800, nowMs: 1_789_604_800_000,
};

describe('the store reading and the verdict', () => {
  it('a bound programme is `programme-bound`, after every other store conjunct', () => {
    expect(archivedExpiryStoreSkip({ ...CLEAR, boundProgramme: 'lifecycle' })).toBe('programme-bound');
    expect(archivedExpiryStoreSkip(CLEAR)).toBeNull();
    expect(archivedExpiryStoreSkip({ ...CLEAR, openClaimant: true, boundProgramme: 'lifecycle' })).toBe('coordinating');
    expect(archivedExpiryStoreSkip({ ...CLEAR, reviewing: true, boundProgramme: 'lifecycle' })).toBe('review-open');
  });

  it('past the instant, a bound coordinator is held; unbound it is eligible', () => {
    expect(archivedExpiryVerdict(base)).toEqual({ eligible: false, why: 'programme-bound' });
    expect(archivedExpiryVerdict({ ...base, store: CLEAR })).toEqual({ eligible: true });
  });

  it('before the instant it reads as any row does: unknown first (so the lane learns it), then not yet', () => {
    expect(archivedExpiryVerdict({ ...base, expiresAt: null })).toEqual({ eligible: false, why: 'expiry-unknown' });
    expect(archivedExpiryVerdict({ ...base, nowMs: 1_789_604_799_999 })).toEqual({ eligible: false, why: 'not-yet' });
  });
});

describe('telling the hold once per archive', () => {
  const entry = archivedExpiryEntry(1_789_000_000);
  const held = { eligible: false as const, why: 'programme-bound' as const };

  it('tells the programme on the first held pass, and not again while the entry remembers it', () => {
    expect(boundHoldToTell(entry, held, base.store)).toBe('lifecycle');
    expect(boundHoldToTell({ ...entry, boundTold: 'lifecycle' }, held, base.store)).toBeNull();
  });

  it('tells nothing for any other verdict', () => {
    expect(boundHoldToTell(entry, { eligible: false, why: 'not-yet' }, base.store)).toBeNull();
    expect(boundHoldToTell(entry, { eligible: true }, base.store)).toBeNull();
  });
});

describe('the item: one per programme and archive', () => {
  const { title } = boundHoldItemOf('lifecycle', 'demo-coord');
  const ARCH_S = 1_789_000_000;

  it('names the programme, the coordinator and the three ways out', () => {
    expect(title).toBe("Programme lifecycle's coordinator demo-coord is archived: restore it, hand the programme over, or end it");
  });

  it('an open server item with the title stands, whenever it was raised', () => {
    expect(boundHoldItemStands([{ title, state: 'open', raisedAt: 1, origin: 'ccrc' }], title, ARCH_S)).toBe(true);
  });

  it('a closed one stands for its own archive only', () => {
    expect(boundHoldItemStands([{ title, state: 'dismissed', raisedAt: ARCH_S * 1000 + 5, origin: 'ccrc' }], title, ARCH_S)).toBe(true);
    expect(boundHoldItemStands([{ title, state: 'dismissed', raisedAt: ARCH_S * 1000 - 5, origin: 'ccrc' }], title, ARCH_S)).toBe(false);
  });

  it('a look-alike a session raised, or another title, does not stand', () => {
    expect(boundHoldItemStands([{ title, state: 'open', raisedAt: 1, origin: 'coordinator' }], title, ARCH_S)).toBe(false);
    expect(boundHoldItemStands([{ title: `${title}.`, state: 'open', raisedAt: 1, origin: 'ccrc' }], title, ARCH_S)).toBe(false);
  });
});
