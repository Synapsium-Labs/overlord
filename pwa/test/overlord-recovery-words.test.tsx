// What the console says while the renewal condition (`generation-degraded`) holds the Overlord at Chat only (#5670). The one cause
// stands for a renewal that stopped, and for a session that runs and is not verified yet, so each line must be true of the state
// it is drawn in, or of both where the console cannot tell them apart. Fixture ids only; nothing renews.
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { reviveFleetSession } from '../../shared/api';
import type { LadderWire } from '../../shared/overlord-ladder';
import { DecisionAuthority } from '../src/overlord/ThroneModes';
import { causeWords } from '../src/overlord/ladderWords';
import { OverlordRecovery } from '../src/screens/settings/OverlordRecovery';
import { useFleetStore } from '../src/stores/fleet';
import { useOverlordStore } from '../src/stores/overlord';

const ID = 'overlord-quiet-otter';
const held: LadderWire = { ok: true, operatorRung: 'full', operatorRungSource: 'set', effectiveRung: 'chat',
  binding: [{ cause: 'generation-degraded', kind: 'condition', cap: 'chat', reading: 'standing', known: true }],
  latches: [], conditions: [], narrowing: { kind: 'none' } } as unknown as LadderWire;

afterEach(() => {
  cleanup();
  useFleetStore.setState({ sessions: [], fleetFrameSeen: false });
  useOverlordStore.setState({ ladder: { state: 'loading' } });
});

/** The recovery panel's words over one generation as the fleet frame carries it; null: no frame names the session. */
function panel(generation: Record<string, unknown> | null): string {
  useOverlordStore.setState({ ladder: { state: 'answered', value: held } as never });
  useFleetStore.setState({ fleetFrameSeen: true, sessions: generation === null ? [] : [reviveFleetSession({ id: ID, wrapper: 'lane-a', home: 'lane-a',
    project: 'project-a', workdir: '/w', status: 'idle', dialogPending: false, ultracode: false, role: 'overlord',
    generation: { kind: 'live', term: 1, n: 5, due: { kind: 'none' }, lane: 'live', ...generation } })!] });
  const text = render(createElement(OverlordRecovery, { id: ID })).container.textContent ?? '';
  cleanup();
  return text;
}

const STOPPED = /last renewal stopped before the session was ready/;
const UNVERIFIED = /not verified yet\. It has Chat only until a live check passes/;

describe('Settings, while the Overlord is held at Chat only by its renewal', () => {
  it('a session that runs and is not verified is never said to have stopped, and a stopped renewal still is', () => {
    for (const running of [{ notVerified: { why: 'nothing-fair' } }, {}, { phase: 'renewing' }]) {
      expect(panel(running), JSON.stringify(running)).toMatch(UNVERIFIED);
      expect(panel(running), JSON.stringify(running)).not.toMatch(STOPPED);
      expect(panel(running), JSON.stringify(running)).toMatch(/Chat only/);
    }
    expect(panel({ phase: 'degraded', stoppedAt: 'checks-failed' })).toMatch(STOPPED);
    expect(panel({ phase: 'degraded', stoppedAt: 'checks-failed' })).not.toMatch(UNVERIFIED);
  });

  it('says how each state ends: a running session is checked again on its next card read, a stopped one is renewed', () => {
    expect(panel({ notVerified: { why: 'nothing-fair' } })).toMatch(/checked again when it next reads its card/);
    expect(panel({ phase: 'degraded', stoppedAt: 'checks-failed' })).toMatch(/Renew the session to repeat the checks/);
  });

  it('claims neither state where no frame says which it is', () => {
    const text = panel(null);
    expect(text).toContain(causeWords('generation-degraded').text);
    expect(text).not.toMatch(STOPPED); expect(text).not.toMatch(UNVERIFIED);
  });
});

describe('the lines that cannot tell the two states apart', () => {
  it('name both, and ask for no renewal where a check is enough', () => {
    expect(causeWords('generation-degraded').text).toMatch(/degraded or is not verified yet/);
    useOverlordStore.setState({ ladder: { state: 'answered', value: held } as never });
    const text = render(createElement(DecisionAuthority)).container.textContent ?? '';
    expect(text).toMatch(/Recovery requires a renewal check that passes/);
    expect(text).not.toMatch(/successful renewal/);
  });
});
