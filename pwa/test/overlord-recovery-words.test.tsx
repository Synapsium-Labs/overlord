// What the console says while the renewal condition (`generation-degraded`) holds the Overlord at Chat only (#5670). The one cause
// stands for a renewal that stopped, for a session that runs and is not verified yet, and for a renewal under way, whose call may
// still be refused and leave a verified session as it was. So each line must be true of the state it is drawn in, or of all three
// where the console cannot tell them apart. Fixture ids only; nothing renews.
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { reviveFleetSession } from '../../shared/api';
import type { LadderWire } from '../../shared/overlord-ladder';
import { DecisionAuthority } from '../src/overlord/ThroneModes';
import { LadderPart } from '../src/overlord/LadderPart';
import { causeWords } from '../src/overlord/ladderWords';
import type { LadderDoors } from '../src/overlord/useLadderDoors';
import { OverlordRecovery } from '../src/screens/settings/OverlordRecovery';
import { renewLine } from '../src/session/generationWords';
import { useFleetStore } from '../src/stores/fleet';
import { useOverlordStore } from '../src/stores/overlord';

const ID = 'overlord-quiet-otter';
const binding = [{ cause: 'generation-degraded', kind: 'condition', cap: 'chat', reading: 'standing', known: true }];
const held: LadderWire = { ok: true, operatorRung: 'full', operatorRungSource: 'set', effectiveRung: 'chat', binding,
  latches: [], conditions: [{ cause: 'generation-degraded', reading: 'standing', effect: { kind: 'cap', cap: 'chat' } }], rungs: [],
  narrowing: { kind: 'none' } } as unknown as LadderWire;

afterEach(() => {
  cleanup();
  useFleetStore.setState({ sessions: [], fleetFrameSeen: false });
  useOverlordStore.setState({ ladder: { state: 'loading' } });
});

/** The recovery panel's words over one generation as the fleet frame carries it; null: no frame names the session. */
function panel(generation: Record<string, unknown> | null, ladder: LadderWire = held): string {
  useOverlordStore.setState({ ladder: { state: 'answered', value: ladder } as never });
  useFleetStore.setState({ fleetFrameSeen: true, sessions: generation === null ? [] : [reviveFleetSession({ id: ID, wrapper: 'lane-a', home: 'lane-a',
    project: 'project-a', workdir: '/w', status: 'idle', dialogPending: false, ultracode: false, role: 'overlord',
    generation: { kind: 'live', term: 1, n: 5, due: { kind: 'none' }, lane: 'live', ...generation } })!] });
  const text = render(createElement(OverlordRecovery, { id: ID })).container.textContent ?? '';
  cleanup();
  return text;
}

const STOPPED = /last renewal stopped before the session was ready/;
const UNVERIFIED = /not verified yet\. It has Chat only until a live check passes/;
const UNDER_WAY = /A renewal is in progress\. The session has Chat only for now\./;
/** What is false of a verified session whose call is out, or of a call that may be refused: that the session is not verified, that
 *  the renewal stopped, that a check is owed, or that the level comes back. */
const TOO_MUCH = /not verified|stopped|check|comes back|restored/i;

describe('Settings, while the Overlord is held at Chat only by its renewal', () => {
  it('a session that runs and is not verified is never said to have stopped, and a stopped renewal still is', () => {
    for (const why of ['nothing-fair', 'a-later-word']) {
      const running = panel({ notVerified: { why } });
      expect(running, why).toMatch(UNVERIFIED); expect(running, why).toMatch(/Session statusChat only/);
      expect(running, why).not.toMatch(STOPPED); expect(running, why).not.toMatch(UNDER_WAY);
    }
    const stopped = panel({ phase: 'degraded', stoppedAt: 'checks-failed' });
    expect(stopped).toMatch(STOPPED); expect(stopped).toMatch(/Chat only/);
    expect(stopped).not.toMatch(UNVERIFIED); expect(stopped).not.toMatch(UNDER_WAY);
  });

  it('a running session whose frame gives no reason claims neither: it was never checked, or it is verified and the level on the page is an old answer', () => {
    const text = panel({});
    expect(text).toMatch(/Session statusChat only/);
    expect(text).toMatch(/The session has Chat only for now\. ?If a live check is still owed, it runs when the session next reads its card\./);
    expect(text).not.toMatch(UNVERIFIED); expect(text).not.toMatch(STOPPED); expect(text).not.toMatch(UNDER_WAY);
    expect(text).not.toMatch(/not verified|checked again/);
  });

  it('a call that is refused gives the running session back before the page asks for the level again: no word calls it not verified', () => {
    useOverlordStore.setState({ ladder: { state: 'answered', value: held } as never });
    const frame = (generation: Record<string, unknown>): void => useFleetStore.setState({ fleetFrameSeen: true, sessions: [reviveFleetSession({ id: ID,
      wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w', status: 'idle', dialogPending: false, ultracode: false, role: 'overlord',
      generation: { kind: 'live', term: 1, n: 5, due: { kind: 'none' }, lane: 'live', ...generation } })!] });
    frame({ phase: 'renewing' });
    const { container } = render(createElement(OverlordRecovery, { id: ID }));
    expect(container.textContent).toMatch(UNDER_WAY);
    act(() => { frame({ holdOff: { until: Date.now() + 60 * 60_000 } }); }); // the level on the page is still the old answer
    expect(container.textContent).toMatch(/Session statusChat only/);
    expect(container.textContent).toMatch(/The session has Chat only for now\./);
    expect(container.textContent).not.toMatch(/not verified|checked again|A renewal is in progress|last renewal stopped/);
    act(() => { useOverlordStore.setState({ ladder: { state: 'answered', value: { ...held, effectiveRung: 'full', binding: [] } } as never }); });
    expect(container.textContent).toMatch(/Session statusFull/); expect(container.textContent).not.toMatch(/Chat only/);
  });

  it('while a renewal is under way both lines say only that, and Chat only: true of a verified session whose call may be refused, and of a new conversation', () => {
    const text = panel({ phase: 'renewing' });
    expect(text).toMatch(UNDER_WAY);
    expect(text).toMatch(/Nothing to do while the renewal runs\. The result shows here when it ends\./);
    expect(text).not.toMatch(TOO_MUCH);
    expect(text).toMatch(/Session statusChat only/);
  });

  it('while a renewal is under way and the level is not held yet, nothing says Chat only', () => {
    const text = panel({ phase: 'renewing' }, { ...held, effectiveRung: 'full', binding: [] } as LadderWire);
    expect(text).toMatch(/Session statusFull/); expect(text).toMatch(/Nothing to do while the renewal runs/);
    expect(text).not.toMatch(/Chat only/); expect(text).not.toMatch(/Renew to start/);
  });

  it('a rehearsal is not called a renewal in progress: it reads the words that are true of every state', () => {
    const text = panel({ phase: 'renewing', lane: 'shadow' });
    expect(text).toContain(causeWords('generation-degraded').text);
    expect(text).toMatch(/Shadow mode records a request without starting a renewal/);
    expect(text).not.toMatch(UNDER_WAY); expect(text).not.toMatch(UNVERIFIED); expect(text).not.toMatch(STOPPED);
  });

  it('says how each state ends: a running session is checked again on its next card read, a stopped one is renewed', () => {
    expect(panel({ notVerified: { why: 'nothing-fair' } })).toMatch(/checked again when it next reads its card/);
    expect(panel({ phase: 'degraded', stoppedAt: 'checks-failed' })).toMatch(/Renew the session to repeat the checks/);
  });

  it('claims no state where no frame says which it is', () => {
    const text = panel(null);
    expect(text).toContain(causeWords('generation-degraded').text);
    expect(text).toMatch(/Session statusChat only/);
    expect(text).not.toMatch(STOPPED); expect(text).not.toMatch(UNVERIFIED); expect(text).not.toMatch(UNDER_WAY);
  });
});

describe('the lines that cannot tell the states apart', () => {
  /** True of a renewal that stopped, of one under way and of a session not verified yet: it names none of them as the fact. */
  const NEUTRAL = "The Overlord's renewal or live check is not complete";

  it('the cause\'s one sentence is true of a stopped renewal, a session not verified yet and a renewal under way', () => {
    expect(causeWords('generation-degraded')).toEqual({ text: NEUTRAL, known: true });
  });

  it('the ladder shows it where the cause binds and among the conditions', () => {
    useOverlordStore.setState({ ladder: { state: 'answered', value: held } as never });
    const { container } = render(createElement(LadderPart, { doors: { door: null, said: null, busy: false } as unknown as LadderDoors }));
    expect(container.querySelector('[data-binding="generation-degraded"]')?.textContent).toContain(NEUTRAL);
    expect(container.querySelector('[data-condition="generation-degraded"]')?.textContent).toContain(NEUTRAL);
    expect(container.textContent).not.toMatch(/degraded or|not verified yet/);
  });

  it('the decision panel says it with Chat only, and asks for no renewal and no check', () => {
    useOverlordStore.setState({ ladder: { state: 'answered', value: held } as never });
    const text = render(createElement(DecisionAuthority)).container.textContent ?? '';
    expect(text).toMatch(/^Chat only · Discuss here, then decide in the original control\./);
    expect(text).toContain(`${NEUTRAL}.`);
    expect(text).not.toMatch(/requires|that passes|successful renewal/);
  });

  it('the Renew now row names it where it still binds a rung the operator set to Chat', () => {
    const row = { kind: 'not-restored', why: { kind: 'rung', ladder: { ...held, operatorRung: 'chat' } } } as unknown as Parameters<typeof renewLine>[1];
    expect(renewLine(null, row)!.text).toBe(`Not restored · ${NEUTRAL} still binds the Overlord's rung`);
  });
});
