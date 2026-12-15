// server/test/continuity-launch-profile.test.ts
//
// `compactThresholdFor` (Overlord W1a launch profiles, Task 4; spec §3.3.4, C39): the auto-compact point of a long-lived
// role, from its launch profile and its measured window. The cases live in `sim/launchProfileSets.ts`, so the mutation
// floor (`sim/mutation-floors.test.ts`) runs the same oracle against each mutant. The hard cap is read from the renewal
// deciders (`hardCapTokens`); `single-definition/` holds it to that one definition.
import { describe, expect, it } from 'vitest';
import { FLEET_ROLE_NAMES } from '../../shared/fleetRoles.js';
import * as launchRowModule from '../../shared/launchRow.js';
import * as launchProfileModule from '../src/continuity/launchProfile.js';
import { committedDigest, compactThresholdCases, launchRowCases } from './sim/launchProfileSets.js';

describe('compactThresholdFor (C39)', () => {
  for (const [name, run] of Object.entries(compactThresholdCases(launchProfileModule))) it(name, run);
});

// The composer lives in `shared/launchRow.ts` since own lists W1a; the server file re-exports it, so the cases run on both.
describe('launchRowOf and launchRowTextOf: the one projection ccd reads (Overlord W1 sandbox, Task 2; Review Focus 4)', () => {
  for (const [name, run] of Object.entries(launchRowCases(launchRowModule))) it(name, run);
  for (const [name, run] of Object.entries(launchRowCases(launchProfileModule))) it(`through the server's re-export: ${name}`, run);
});

describe('launchDigestOf: the sha256 of launchRowTextOf, the digest ccd computes (own lists W1a, m11)', () => {
  it('launchDigestOf is jq -cS over the committed row, for every role', () => {
    for (const role of FLEET_ROLE_NAMES) expect(launchProfileModule.launchDigestOf(role), role).toBe(committedDigest(role));
  });
});
