// The operator's request doors' deciders (Overlord W2 operator request doors, Task 1; plan docs/superpowers/plans/
// 2026-11-16-overlord-w2/w2-operator-request-doors.md §4 Tables 2 and 3, §9 Task 1): `operatorTapPlan`, `racedActOutcomes` and
// `requestGroupOf` over the real `server/src/coord/operatorRequestTaps.ts`. The cases live in `operatorRequestTapCases.ts` and run
// against each named mutant in `sim/operatorRequestTapSets.ts`; their expected answers come from the plan, not from the decider.
import { describe, it } from 'vitest';
import * as deciders from '../src/coord/operatorRequestTaps.js';
import {
  operatorTapPlanCases, racedActOutcomesCases, requestGroupOfCases, requestListOrderCases,
} from './operatorRequestTapCases.js';

describe('operatorTapPlan: Table 2, first match (OD2, OD3)', () => {
  for (const [name, run] of Object.entries(operatorTapPlanCases(deciders))) it(name, run);
});

describe('racedActOutcomes: concurred or superseded, never overturned (OD2)', () => {
  for (const [name, run] of Object.entries(racedActOutcomesCases(deciders))) it(name, run);
});

describe('requestGroupOf: Table 3, first match (OD10)', () => {
  for (const [name, run] of Object.entries(requestGroupOfCases(deciders))) it(name, run);
});

describe('requestListOrder: the requests read\'s order (plan §5)', () => {
  for (const [name, run] of Object.entries(requestListOrderCases(deciders))) it(name, run);
});
