// The hold-off on the fleet frame (Renew now for the Overlord, wave 410): `FleetSession.generation.holdOff`, decided by
// `fleetGenerationOf` beside `due`. The lane keeps the hold-off in observed time on the identity's accumulator; the frame
// carries its end in wall-clock ms while it stands, by the feed's own rule (`holdOffStands`), and nothing otherwise. Pure:
// generation rows as one assembly read them, no store and no clock. Fixture ids only.
import { describe, expect, it } from 'vitest';
import { HOLD_OFF_MS } from '../../shared/continuity.js';
import { sessionGenerationOf } from '../../shared/sessionGeneration.js';
import {
  fleetGenerationOf, generationHoldOffOf, type FleetGenerationReads, type FleetGenerationRow,
} from '../src/continuity/fleetGeneration.js';

const NOW = 1_800_000_000_000;
const SESSION = 'lane-a-project-a';

const gen = (over: Partial<FleetGenerationRow> = {}): FleetGenerationRow => ({
  id: 7, identity: SESSION, term: 1, n: 4, state: 'active', dueWhy: null, dueClass: null,
  observed: { ms: 50_000 }, holdOffUntilObservedMs: null, ...over,
});
const reads = (row: FleetGenerationRow): FleetGenerationReads => ({ ok: true, rows: [row], designation: { kind: 'none' } });

describe('the hold-off on the fleet frame', () => {
  it('rides while it stands, its end the assembly clock plus the observed time left', () => {
    // Set on a step at observed 50 s: it ends at 50 s + HOLD_OFF_MS on the accumulator; 20 s have passed since.
    const row = gen({ observed: { ms: 70_000 }, holdOffUntilObservedMs: 50_000 + HOLD_OFF_MS });
    const g = fleetGenerationOf(reads(row), SESSION, undefined, NOW);
    expect(g).toEqual({ kind: 'live', term: 1, n: 4, due: { kind: 'none' }, holdOff: { until: NOW + HOLD_OFF_MS - 20_000 } });
    // The one reader reads it as sent.
    expect(sessionGenerationOf({ generation: g })).toMatchObject({ kind: 'live', holdOff: { until: NOW + HOLD_OFF_MS - 20_000 } });
  });

  it('rides beside a degraded phase too: every step into degraded sets one', () => {
    const row = gen({ state: 'degraded', observed: { ms: 60_000 }, holdOffUntilObservedMs: 60_000 + HOLD_OFF_MS });
    expect(fleetGenerationOf(reads(row), SESSION, undefined, NOW)).toMatchObject({ phase: 'degraded', holdOff: { until: NOW + HOLD_OFF_MS } });
  });

  it('is left out once it has passed, when none was set, and when the caller draws no frame', () => {
    const passed = gen({ observed: { ms: 50_000 + HOLD_OFF_MS }, holdOffUntilObservedMs: 50_000 + HOLD_OFF_MS });
    expect(fleetGenerationOf(reads(passed), SESSION, undefined, NOW)).not.toHaveProperty('holdOff');
    expect(generationHoldOffOf(passed, NOW)).toBeNull();
    expect(fleetGenerationOf(reads(gen()), SESSION, undefined, NOW)).not.toHaveProperty('holdOff');
    const standing = gen({ observed: { ms: 70_000 }, holdOffUntilObservedMs: 50_000 + HOLD_OFF_MS });
    expect(fleetGenerationOf(reads(standing), SESSION)).not.toHaveProperty('holdOff');
  });

  it('where the observed clock and the wall clock part, each frame re-estimates the end from the observed time left', () => {
    const end = 50_000 + HOLD_OFF_MS;
    // Both clocks run together: a minute later on each, the estimated end does not move.
    const first = generationHoldOffOf(gen({ observed: { ms: 70_000 }, holdOffUntilObservedMs: end }), NOW);
    const together = generationHoldOffOf(gen({ observed: { ms: 130_000 }, holdOffUntilObservedMs: end }), NOW + 60_000);
    expect(together).toEqual(first);
    // The observed clock stood still while the wall clock ran (a box asleep, or a lane that did not advance the accumulator):
    // the hold-off has not run down, so the next frame's end is later by the wall time that passed. A frame drawn before is
    // never read as the hold-off having ended: the server sends the field only while the hold-off stands.
    const stood = generationHoldOffOf(gen({ observed: { ms: 70_000 }, holdOffUntilObservedMs: end }), NOW + 60_000);
    expect(stood).toEqual({ until: first!.until + 60_000 });
    // The observed clock ran ahead of the frame's wall clock (an assembly late on a busy box): the end is nearer, never past.
    const ahead = generationHoldOffOf(gen({ observed: { ms: 130_000 }, holdOffUntilObservedMs: end }), NOW);
    expect(ahead).toEqual({ until: first!.until - 60_000 });
    expect(ahead!.until).toBeGreaterThan(NOW);
  });

  it('a frame from a server that does not say (an older one) carries no key, and the row reads as it did before the field', () => {
    const older = { kind: 'live', term: 1, n: 4, due: { kind: 'none' } };
    expect(sessionGenerationOf({ generation: older })).toEqual({ kind: 'live', term: 1, n: 4, phase: null, due: { kind: 'none' },
      headroom: null, holdOff: null, stoppedAt: null });
  });

  it('the boundary is the feed\'s own: one ms before the end stands, the end itself does not', () => {
    const end = 50_000 + HOLD_OFF_MS;
    expect(generationHoldOffOf(gen({ observed: { ms: end - 1 }, holdOffUntilObservedMs: end }), NOW)).toEqual({ until: NOW + 1 });
    expect(generationHoldOffOf(gen({ observed: { ms: end }, holdOffUntilObservedMs: end }), NOW)).toBeNull();
  });
});
