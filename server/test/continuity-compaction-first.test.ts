// Compaction first, renewal second, for coordinators (coordinator unattended work, plan 2026-12-12-coordinator-unattended-work,
// Task C1-1; spec 2026-12-12-coordinator-unattended-work-design.md §9.1, §9.4 and §9.5, which amend the Overlord spec's C39, C50,
// Table 3.3.11b and M13 for the coordinator role; D-9614).
//
// Three changes, each pinned here against the real modules:
// - `precompactField` takes the role and answers `refuse` only for a role whose renewal rows hold `compaction-refused`
//   (`RENEWAL_ROWS[role]`), which is the Overlord alone: a coordinator's proactive compaction is allowed at any budget count;
// - the coordinator's compact point sits BELOW its hard cap (`aboveHardCapPts: -10`), the Overlord's stays above it (+10), and
//   `compactThresholdFor` answers null below 10 percent (ccd's `_route_valid` floor for `compact`);
// - `two-compactions` and `compaction-refused` leave the coordinator's rows, and stay on the Overlord's.
// The hard cap and the expected figures are written out, so the oracle does not read the code it judges; every figure was
// measured through the real `compactThresholdFor` on this branch (the task note records the sweep).
import { describe, expect, it } from 'vitest';
import { FLEET_ROLES, FLEET_ROLE_NAMES } from '../../shared/fleetRoles.js';
import { SOFT_BUDGET } from '../../shared/continuity.js';
import * as precompactModule from '../src/continuity/precompact.js';
import { precompactField, precompactRetractions } from '../src/continuity/precompact.js';
import { precompactFieldCases } from './sim/compactionSets.js';
import { compactThresholdFor } from '../src/continuity/launchProfile.js';
import { RENEWAL_ROWS } from '../src/continuity/renewalDue.js';

const COORDINATOR = FLEET_ROLES.coordinator.launchProfile;
const OVERLORD = FLEET_ROLES.overlord.launchProfile;
/** The hard cap, written out (Table 3.3.11b): 250,000 tokens or half the window, whichever is lower. */
const cap = (w: number): number => Math.min(250_000, w / 2);
/** The compact point in tokens: the percent of the window, rounded up. */
const pointOf = (pct: number, w: number): number => Math.ceil((pct * w) / 100);

describe('precompactField takes the role: refuse only where the role\'s rows hold compaction-refused', () => {
  // The decider's cases are written once, in `sim/compactionSets.ts`, and run here against the real module; the floors suite
  // runs them against each of its mutants (`precompact.ts#precompactField`).
  for (const [name, run] of Object.entries(precompactFieldCases(precompactModule))) it(name, run);

  it('the oracle\'s budget count is the real one', () => {
    expect(SOFT_BUDGET.count).toBe(3);
  });

  it('for every role, refuse under the budget exactly when its renewal rows hold compaction-refused: the Overlord alone', () => {
    for (const role of FLEET_ROLE_NAMES) {
      expect(precompactField(role, 0), role).toBe(RENEWAL_ROWS[role].includes('compaction-refused') ? 'refuse' : 'allow');
    }
    expect(FLEET_ROLE_NAMES.filter((r) => precompactField(r, 0) === 'refuse')).toEqual(['overlord']);
  });

  it('the retraction is unchanged: it reads the field alone, never the role', () => {
    const rows = [{ id: 'a', precompact: 'refuse' }, { id: 'b', precompact: 'allow' }, { id: 'c', precompact: 'refuse' }];
    expect(precompactRetractions(rows, false, null)).toEqual(['a', 'c']);
    expect(precompactRetractions(rows, true, new Set(['a']))).toEqual(['c']);
    expect(precompactRetractions(rows, true, null)).toEqual([]);
  });
});

describe('the compact point: the coordinator below its hard cap, the Overlord above it', () => {
  it('the profiles: the coordinator steps -10 points from its cap, the Overlord +10, both with idle compaction off', () => {
    expect(COORDINATOR.compaction).toStrictEqual({ settings: { idleCompaction: false }, aboveHardCapPts: -10 });
    expect(OVERLORD.compaction).toStrictEqual({ settings: { idleCompaction: false }, aboveHardCapPts: 10 });
  });

  it('the coordinator on 200,000, 400,000 and 1,000,000 tokens: 40, 40 and 15 percent, each point below the hard cap', () => {
    const want: [number, number, number][] = [[200_000, 40, 114_000], [400_000, 40, 194_000], [1_000_000, 15, 184_000]];
    for (const [w, pct, windowTokens] of want) {
      expect(compactThresholdFor(COORDINATOR, w), String(w)).toStrictEqual({ pct, windowTokens });
      expect(pointOf(pct, w), String(w)).toBeLessThan(cap(w));
    }
  });

  it('the Overlord on the same windows: 60, 60 and 35 percent, each point above the hard cap (C39 as approved)', () => {
    const want: [number, number, number][] = [[200_000, 60, 154_000], [400_000, 60, 274_000], [1_000_000, 35, 384_000]];
    for (const [w, pct, windowTokens] of want) {
      expect(compactThresholdFor(OVERLORD, w), String(w)).toStrictEqual({ pct, windowTokens });
      expect(pointOf(pct, w), String(w)).toBeGreaterThan(cap(w));
    }
  });

  it('the floor: under 10 percent no point is written (2,000,000 would be 3 percent, 1,315,790 would be 9); 1,315,789 and 1,250,000 give 10', () => {
    expect(compactThresholdFor(COORDINATOR, 2_000_000)).toBeNull();
    expect(compactThresholdFor(COORDINATOR, 1_315_790)).toBeNull();
    expect(compactThresholdFor(COORDINATOR, 1_315_789)).toStrictEqual({ pct: 10, windowTokens: 165_579 });
    expect(compactThresholdFor(COORDINATOR, 1_250_000)).toStrictEqual({ pct: 10, windowTokens: 159_000 });
    // The Overlord's +10 never reaches the floor: its band's far end is unchanged.
    expect(compactThresholdFor(OVERLORD, 2_000_000)).toStrictEqual({ pct: 23, windowTokens: 494_000 });
  });
});

describe('the renewal rows: two soft rows leave the coordinator\'s list and stay on the Overlord\'s', () => {
  it('the coordinator\'s rows lack two-compactions and compaction-refused', () => {
    expect(RENEWAL_ROWS.coordinator).not.toContain('two-compactions');
    expect(RENEWAL_ROWS.coordinator).not.toContain('compaction-refused');
    expect(RENEWAL_ROWS.coordinator).toEqual(['operator', 'hard-cap', 'not-local', 'resumed-long', 'new-install', 'probe-failed', 'wave-boundary']);
  });

  it('the Overlord keeps both', () => {
    expect(RENEWAL_ROWS.overlord).toContain('two-compactions');
    expect(RENEWAL_ROWS.overlord).toContain('compaction-refused');
  });
});
