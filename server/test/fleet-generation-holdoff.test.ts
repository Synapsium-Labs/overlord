// The hold-off on the fleet frame (Renew now for the Overlord, wave 410): `FleetSession.generation.holdOff`, decided by
// `fleetGenerationOf` beside `due`. The lane keeps the hold-off in observed time on the identity's accumulator; the frame
// carries its end in whole wall-clock ms while it stands, by the feed's own rule (`holdOffStands`), and nothing otherwise. The
// end is anchored to the wall time of the lane's last observation (the stamp's `mono` on the watcher's clock sample of the
// lane's last pass), so it does not move from frame to frame between passes (fix round 1 of review 6536, F1 and F5). Pure:
// generation rows as one assembly read them and one clock sample, no store. The assembly and the lane are in
// `fleet-generation-holdoff-assembly.test.ts`. Fixture ids only.
import { describe, expect, it } from 'vitest';
import { HOLD_OFF_MS } from '../../shared/continuity.js';
import { sessionGenerationOf } from '../../shared/sessionGeneration.js';
import {
  fleetGenerationOf, generationHoldOffOf, type FleetGenerationReads, type FleetGenerationRow, type GenerationLaneSample,
} from '../src/continuity/fleetGeneration.js';

const NOW = 1_800_000_000_000;
const MONO = 5_000_000;
const PROC = 'proc-a';
const SESSION = 'lane-a-project-a';

/** The lane's clock sample: wall `NOW` at mono `MONO` on process `PROC` unless overridden; a stamp read at `MONO` was read at `NOW`. */
const anchor = (over: Partial<GenerationLaneSample> = {}): GenerationLaneSample =>
  ({ wallMs: NOW, monoMs: MONO, proc: PROC, live: true, ...over });
const gen = (over: Partial<FleetGenerationRow> = {}): FleetGenerationRow => ({
  id: 7, identity: SESSION, term: 1, n: 4, state: 'active', dueWhy: null, dueClass: null,
  observed: { ms: 50_000, mono: MONO, proc: PROC }, holdOffUntilObservedMs: null, proven: true, provenBy: 'live', ...over,
});
const at = (ms: number, mono = MONO, proc = PROC): FleetGenerationRow['observed'] => ({ ms, mono, proc });
const reads = (row: FleetGenerationRow): FleetGenerationReads => ({ ok: true, rows: [row], designation: { kind: 'none' } });

describe('the hold-off on the fleet frame', () => {
  it('rides while it stands, its end the wall time of the lane\'s observation plus the observed time left', () => {
    // Set on a step at observed 50 s: it ends at 50 s + HOLD_OFF_MS on the accumulator; the lane observed 70 s, at wall NOW.
    const row = gen({ observed: at(70_000), holdOffUntilObservedMs: 50_000 + HOLD_OFF_MS });
    const g = fleetGenerationOf(reads(row), SESSION, undefined, anchor());
    expect(g).toEqual({ kind: 'live', term: 1, n: 4, due: { kind: 'none' }, holdOff: { until: NOW + HOLD_OFF_MS - 20_000 }, lane: 'live' });
    // The one reader reads it as sent.
    expect(sessionGenerationOf({ generation: g })).toMatchObject({ kind: 'live', holdOff: { until: NOW + HOLD_OFF_MS - 20_000 } });
  });

  it('a stamp read before the sample is put on the wall clock at its own mono reading', () => {
    // The lane stamped at MONO, then sampled both clocks 400 ms later: the observation was at wall NOW - 400.
    const row = gen({ observed: at(70_000), holdOffUntilObservedMs: 50_000 + HOLD_OFF_MS });
    expect(generationHoldOffOf(row, anchor({ wallMs: NOW + 400, monoMs: MONO + 400 }))).toEqual({ until: NOW + HOLD_OFF_MS - 20_000 });
  });

  it('a fractional accumulator and clock answer a whole millisecond, which the one reader keeps (F1)', () => {
    const row = gen({ observed: at(30_000.4183, MONO + 0.25), holdOffUntilObservedMs: 30_000 + HOLD_OFF_MS });
    const h = generationHoldOffOf(row, anchor({ monoMs: MONO + 0.75 }));
    expect(Number.isSafeInteger(h?.until)).toBe(true);
    expect(h).toEqual({ until: Math.round(NOW - 0.5 + HOLD_OFF_MS - 0.4183) });
    const g = fleetGenerationOf(reads(row), SESSION, undefined, anchor({ monoMs: MONO + 0.75 }));
    expect(sessionGenerationOf({ generation: g })).toMatchObject({ holdOff: { until: h!.until } });
  });

  it('rides beside a degraded phase too: every step into degraded sets one', () => {
    const row = gen({ state: 'degraded', observed: at(60_000), holdOffUntilObservedMs: 60_000 + HOLD_OFF_MS });
    expect(fleetGenerationOf(reads(row), SESSION, undefined, anchor())).toMatchObject({ phase: 'degraded', holdOff: { until: NOW + HOLD_OFF_MS } });
  });

  it('is left out once it has passed, when none was set, and when the caller has no clock sample', () => {
    const passed = gen({ observed: at(50_000 + HOLD_OFF_MS), holdOffUntilObservedMs: 50_000 + HOLD_OFF_MS });
    expect(fleetGenerationOf(reads(passed), SESSION, undefined, anchor())).not.toHaveProperty('holdOff');
    expect(generationHoldOffOf(passed, anchor())).toBeNull();
    expect(fleetGenerationOf(reads(gen()), SESSION, undefined, anchor())).not.toHaveProperty('holdOff');
    const standing = gen({ observed: at(70_000), holdOffUntilObservedMs: 50_000 + HOLD_OFF_MS });
    expect(fleetGenerationOf(reads(standing), SESSION)).not.toHaveProperty('holdOff');
    expect(fleetGenerationOf(reads(standing), SESSION, undefined, null)).not.toHaveProperty('holdOff');
  });

  it('a stamp from another process (a restart before the lane\'s next pass) carries no end: its mono means nothing here', () => {
    const row = gen({ observed: at(70_000, MONO, 'proc-before-restart'), holdOffUntilObservedMs: 50_000 + HOLD_OFF_MS });
    expect(generationHoldOffOf(row, anchor())).toBeNull();
    expect(fleetGenerationOf(reads(row), SESSION, undefined, anchor())).not.toHaveProperty('holdOff');
  });

  it('where the observed clock and the wall clock part, each lane pass re-estimates the end from the observed time left', () => {
    const end = 50_000 + HOLD_OFF_MS;
    const first = generationHoldOffOf(gen({ observed: at(70_000), holdOffUntilObservedMs: end }), anchor());
    // Both clocks run together: a pass a minute later stamps 60 s more observed time, and the end does not move.
    const together = generationHoldOffOf(gen({ observed: at(130_000, MONO + 60_000), holdOffUntilObservedMs: end }),
      anchor({ wallMs: NOW + 60_000, monoMs: MONO + 60_000 }));
    expect(together).toEqual(first);
    // The observed clock stood still while the wall clock ran (a box asleep: the lane re-anchors and observes no time): the
    // hold-off has not run down, so the end is later by the wall time that passed. A frame drawn before is never read as the
    // hold-off having ended: the server sends the field only while the hold-off stands.
    const stood = generationHoldOffOf(gen({ observed: at(70_000, MONO + 60_000), holdOffUntilObservedMs: end }),
      anchor({ wallMs: NOW + 60_000, monoMs: MONO + 60_000 }));
    expect(stood).toEqual({ until: first!.until + 60_000 });
    // The wall clock stepped (an NTP step) while the observed clock ran with mono: the end follows the wall clock as sampled.
    const stepped = generationHoldOffOf(gen({ observed: at(130_000, MONO + 60_000), holdOffUntilObservedMs: end }),
      anchor({ wallMs: NOW + 60_000 - 5_000, monoMs: MONO + 60_000 }));
    expect(stepped).toEqual({ until: first!.until - 5_000 });
  });

  // A frame's own clock is no input here: the end is the row's and the sample's alone. That a frame built later in the same
  // pass carries the same end (F5) is measured through the assembly, in `fleet-generation-holdoff-assembly.test.ts`.
  it('the end is a function of the row and the sample alone: the same pair answers the same end', () => {
    const row = gen({ observed: at(70_000.6, MONO + 0.3), holdOffUntilObservedMs: 50_000 + HOLD_OFF_MS });
    const sample = anchor({ wallMs: NOW + 12, monoMs: MONO + 12.9 });
    const a = fleetGenerationOf(reads(row), SESSION, undefined, sample);
    const b = fleetGenerationOf(reads(row), SESSION, undefined, sample);
    expect(b).toEqual(a);
    expect(a).toHaveProperty('holdOff');
  });

  it('a frame from a server that does not say (an older one) carries no key, and the row reads as it did before the field', () => {
    const older = { kind: 'live', term: 1, n: 4, due: { kind: 'none' } };
    expect(sessionGenerationOf({ generation: older })).toEqual({ kind: 'live', term: 1, n: 4, phase: null, due: { kind: 'none' },
      headroom: null, holdOff: null, stoppedAt: null, lane: null });
  });

  it('the same sample says whether the lane renews: live, shadow, or nothing before the lane\'s first pass (F3, F12)', () => {
    expect(fleetGenerationOf(reads(gen()), SESSION, undefined, anchor())).toMatchObject({ lane: 'live' });
    const shadow = fleetGenerationOf(reads(gen()), SESSION, undefined, anchor({ live: false }));
    expect(shadow).toMatchObject({ lane: 'shadow' });
    expect(sessionGenerationOf({ generation: shadow })).toMatchObject({ lane: 'shadow' });
    expect(fleetGenerationOf(reads(gen()), SESSION, undefined, null)).not.toHaveProperty('lane');
    expect(fleetGenerationOf(reads(gen()), SESSION)).not.toHaveProperty('lane');
    // A word this build does not know is not read.
    expect(sessionGenerationOf({ generation: { kind: 'live', term: 1, n: 4, lane: 'paused' } })).toMatchObject({ lane: null });
  });

  it('the boundary is the feed\'s own: one ms before the end stands, the end itself does not', () => {
    const end = 50_000 + HOLD_OFF_MS;
    expect(generationHoldOffOf(gen({ observed: at(end - 1), holdOffUntilObservedMs: end }), anchor())).toEqual({ until: NOW + 1 });
    expect(generationHoldOffOf(gen({ observed: at(end), holdOffUntilObservedMs: end }), anchor())).toBeNull();
  });
});
