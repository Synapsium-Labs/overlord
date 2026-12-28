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
import { causeWords, latchHoldsOf } from '../src/overlord/ladderWords';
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
const UNVERIFIED = /This session still needs a live check\./;
const UNDER_WAY = /A renewal is in progress\. The session has Chat only\./;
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
    expect(text).toMatch(/The session has Chat only\. ?If a live check is still owed, it runs when the session next reads its card\./);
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
    expect(container.textContent).toMatch(/The session has Chat only\./);
    expect(container.textContent).not.toMatch(/not verified|checked again|A renewal is in progress|last renewal stopped/);
    act(() => { useOverlordStore.setState({ ladder: { state: 'answered', value: { ...held, effectiveRung: 'full', binding: [] } } as never }); });
    expect(container.textContent).toMatch(/Session statusFull/); expect(container.textContent).not.toMatch(/Chat only/);
  });

  it('while a renewal is under way both lines say only that, and Chat only: true of a verified session whose call may be refused, and of a new conversation', () => {
    const text = panel({ phase: 'renewing' });
    expect(text).toMatch(UNDER_WAY);
    expect(text).toMatch(/When the renewal ends, its result shows here\./);
    expect(text).not.toMatch(TOO_MUCH);
    expect(text).toMatch(/Session statusChat only/);
  });

  it('while a renewal is under way and the level is not held yet, nothing says Chat only', () => {
    const text = panel({ phase: 'renewing' }, { ...held, effectiveRung: 'full', binding: [] } as LadderWire);
    expect(text).toMatch(/Session statusFull/); expect(text).toMatch(/When the renewal ends, its result shows here/);
    expect(text).not.toMatch(/Chat only/); expect(text).not.toMatch(/Renew to start/);
  });

  it('a renewal that has not ended after renewal was switched off is not called one in progress: it reads the words that are true of every state', () => {
    const text = panel({ phase: 'renewing', lane: 'shadow' });
    expect(text).toContain(causeWords('generation-degraded').text);
    expect(text).toMatch(/Shadow mode records a request without starting a renewal/);
    expect(text).not.toMatch(UNDER_WAY); expect(text).not.toMatch(UNVERIFIED); expect(text).not.toMatch(STOPPED);
  });

  it('a rehearsal, which sends no phase, reads as the running session it is', () => {
    for (const [more, says] of [[{}, /The session has Chat only\./], [{ notVerified: { why: 'nothing-fair' } }, UNVERIFIED]] as const) {
      const text = panel({ lane: 'shadow', ...more });
      expect(text).toMatch(says); expect(text).toMatch(/Shadow mode records a request without starting a renewal/);
      expect(text).not.toMatch(UNDER_WAY); expect(text).not.toMatch(STOPPED); expect(text).not.toContain(causeWords('generation-degraded').text);
    }
  });

  it('says what comes next: a running session is checked again on its next card read, a stopped one is renewed', () => {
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

// ---------------------------------------------------------------------------------------------------------------------------------
// Every combination of limits, in one table (review 6701). More than one limit can hold the Overlord at Chat, and one that stays
// makes any word on when Chat ends false. So each row compares the panel's whole text, line by line, and its mark.

const SAFEGUARD = 'Two renewal checks failed. A safeguard limits this session to chat. Neither a renewal nor a live check clears it. '
  + 'Check the renewal result and review the safeguard under Authority before clearing it.';
const CAUSE_LINE = "The Overlord's renewal or live check is not complete";
const LOAD = "The Overlord's accounts are past the 95% load line";
const RESTORE = 'A restore was detected';
const UNAVAILABLE = 'Renewal is unavailable until Fleet confirms a live session.';
const SHADOW = 'Shadow mode records a request without starting a renewal.';
const RESULT = 'When the renewal ends, its result shows here.';
const RENEW = 'Renew to start a fresh session with a handover of the current work.';
const FAULT = 'tmux unreachable — no server';

const bind = (cause: string, kind: 'condition' | 'latch') => ({ cause, kind, cap: 'chat', reading: 'standing', known: true });
const GENERATION = bind('generation-degraded', 'condition'); const PROBES = bind('probes-failed-twice', 'latch');
const LOAD_LINE = bind('load-past-95', 'condition'); const RESTORED = bind('restore-detected', 'latch');
type Bound = ReturnType<typeof bind>;
const level = (rows: readonly Bound[]): LadderWire => ({ ...held, effectiveRung: rows.length === 0 ? 'full' : 'chat', binding: rows }) as unknown as LadderWire;

/** The five holds: the frame that makes each, its sentence, and what is next, with the cause binding and without it. */
const HOLDS = {
  'renewal-stopped': { frame: { phase: 'degraded', stoppedAt: 'checks-failed' }, says: 'The last renewal stopped before the session was ready.',
    next: 'Renew the session to repeat the checks. Existing safeguards stay in place.', free: 'Renew the session to repeat the checks. Existing safeguards stay in place.' },
  renewing: { frame: { phase: 'renewing' }, says: 'A renewal is in progress. The session has Chat only.', next: RESULT, free: RESULT },
  unverified: { frame: { notVerified: { why: 'nothing-fair' } }, says: 'This session still needs a live check.',
    next: 'The session is checked again when it next reads its card. A renewal also starts a new check.', free: RENEW },
  running: { frame: {}, says: 'The session has Chat only.', next: 'If a live check is still owed, it runs when the session next reads its card.', free: RENEW },
  // A live renewal that has not ended after renewal was switched off: the one frame that says neither.
  unknown: { frame: { phase: 'renewing', lane: 'shadow' }, says: CAUSE_LINE, next: SHADOW, free: SHADOW },
} as const;
type HoldName = keyof typeof HOLDS;
const HOLD_NAMES = Object.keys(HOLDS) as HoldName[];

const OLD_LEVEL = 'only while the level on the page is an older answer';
/** Each set of limits, and the holds the server cannot send with it, with why: a stopped renewal always holds the generation cause. A
 *  session not verified need not: a rehearsal that was not measured leaves the mark and owes nothing. */
const LIMITS: readonly { name: string; rows: readonly Bound[]; not: Partial<Record<HoldName, string>>; never?: string }[] = [
  { name: 'nothing binds', rows: [], not: { 'renewal-stopped': OLD_LEVEL } },
  { name: 'the generation cause', rows: [GENERATION], not: {} },
  { name: 'the safeguard', rows: [PROBES], not: { 'renewal-stopped': OLD_LEVEL } },
  { name: 'the safeguard, then the generation cause', rows: [PROBES, GENERATION], not: {} },
  { name: 'the generation cause, then the safeguard', rows: [GENERATION, PROBES], not: {}, never: 'it lists a safeguard first' },
  { name: 'the generation cause and the load line', rows: [GENERATION, LOAD_LINE], not: {} },
  { name: 'a restore and the generation cause', rows: [RESTORED, GENERATION], not: {} },
  { name: 'both, with a restore and the load line', rows: [PROBES, RESTORED, GENERATION, LOAD_LINE], not: {} },
  { name: 'the load line', rows: [LOAD_LINE], not: { 'renewal-stopped': OLD_LEVEL } },
];
const has = (rows: readonly Bound[], cause: string): boolean => rows.some((r) => r.cause === cause);
/** The sentences of the limits that are not the safeguard, in the server's order; the safeguard's own line comes after them, once. */
const limitLines = (rows: readonly Bound[], says: string): string[] => [
  ...rows.filter((r) => r !== PROBES).map((r) => (r === GENERATION ? says : r === LOAD_LINE ? LOAD : RESTORE)),
  ...(has(rows, 'probes-failed-twice') ? [SAFEGUARD] : [])];

/** What each circumstance adds to the frame, and the next step where it decides that line by itself. */
const PENDING = { due: { kind: 'due', why: 'operator', cls: 'hard' } };
const AROUND: readonly { name: string; more: Record<string, unknown>; row?: Record<string, unknown>; holds: readonly HoldName[]; next: (h: HoldName) => string | null }[] = [
  { name: 'as it is', more: {}, holds: HOLD_NAMES, next: () => null },
  { name: 'the lane in shadow', more: { lane: 'shadow' }, holds: ['renewal-stopped', 'unverified', 'running'], next: () => SHADOW },
  { name: 'a request pending', more: PENDING, holds: ['renewing', 'unverified', 'running'],
    next: (h) => (h === 'renewing' ? RESULT : 'Waiting for Fleet to confirm the request.') },
  { name: 'the session out of sight, so Renew now is off and says why', more: {}, row: { substrate: { at: 1, text: 'no server' } }, holds: HOLD_NAMES, next: () => FAULT },
  { name: 'a generation that could not be read, so there is no Renew now', more: { kind: 'unmeasured', what: 'the row' }, holds: ['unknown'], next: () => UNAVAILABLE },
  { name: 'no generation, so there is no Renew now', more: { kind: 'none' }, holds: ['unknown'], next: () => UNAVAILABLE },
];

/** The panel: its lines without the generation's status line, the status line with its title, the level and the limited mark. */
function drawn(ladder: LadderWire | null, sessions: readonly unknown[] | null): { lines: string[]; status: string; level: string; limited: string | null; button: boolean } {
  useOverlordStore.setState({ ladder: (ladder === null ? { state: 'loading' } : { state: 'answered', value: ladder }) as never });
  useFleetStore.setState({ fleetFrameSeen: sessions !== null, sessions: (sessions ?? []) as never });
  const { container } = render(createElement(OverlordRecovery, { id: ID }));
  const mark = container.querySelector('.ovs-level')!; const status = container.querySelector('p[role="status"]');
  const out = { lines: [...container.querySelectorAll('p:not([role="status"])')].map((p) => p.textContent ?? ''),
    status: `${status?.textContent ?? ''} ${status?.getAttribute('title') ?? ''}`, level: mark.querySelector('span')!.textContent ?? '',
    limited: mark.getAttribute('data-limited'), button: container.querySelector('button') !== null };
  cleanup();
  return out;
}
const sessionOf = (generation: Record<string, unknown>, row: Record<string, unknown> = {}): unknown => reviveFleetSession({ id: ID, wrapper: 'lane-a',
  home: 'lane-a', project: 'project-a', workdir: '/w', status: 'idle', dialogPending: false, ultracode: false, role: 'overlord', ...row,
  generation: { kind: 'live', term: 1, n: 5, due: { kind: 'none' }, lane: 'live', ...generation } });

/** A sentence that tells when Chat ends, or that the level comes back, is false while any other limit stays. */
const WHEN_CHAT_ENDS = /for now|\bfor the moment\b|comes? back|\brestores\b|nothing to do|Chat[^.]*\b(?:until|while|as long as)\b|\b(?:until|once|after)\b[^.]*\bcheck passes/i;

describe('Settings, under every combination of limits', () => {
  for (const limit of LIMITS) for (const around of AROUND) for (const name of around.holds) {
    const why = limit.never ?? limit.not[name];
    it(`${limit.name} · ${name} · ${around.name}${why === undefined ? '' : ` (the server does not send this together: ${why})`}`, () => {
      const hold = HOLDS[name]; const bound = has(limit.rows, 'generation-degraded');
      const got = drawn(level(limit.rows), [sessionOf({ ...hold.frame, ...around.more }, around.row)]);
      expect(got.lines).toEqual([...limitLines(limit.rows, hold.says), around.next(name) ?? (bound ? hold.next : hold.free)]);
      expect(got.level).toBe(limit.rows.length === 0 ? 'Full' : 'Chat only');
      expect(got.limited).toBe(String(name === 'renewal-stopped' || bound || has(limit.rows, 'probes-failed-twice')));
      expect([...got.lines, got.status].join(' ')).not.toMatch(WHEN_CHAT_ENDS);
      expect(got.button).toBe(around.next(name) !== UNAVAILABLE);
    });
  }

  for (const limit of LIMITS) it(`${limit.name} · no frame yet, or a frame that does not name the session`, () => {
    for (const sessions of [null, []]) {
      const got = drawn(level(limit.rows), sessions);
      expect(got.lines).toEqual([...limitLines(limit.rows, CAUSE_LINE), UNAVAILABLE]);
      expect(got.level).toBe(limit.rows.length === 0 ? 'Full' : 'Chat only'); expect(got.button).toBe(false);
      expect(got.limited).toBe(String(has(limit.rows, 'generation-degraded') || has(limit.rows, 'probes-failed-twice')));
    }
  });

  it('a level that was not read names no limit, and only a stopped renewal is marked', () => {
    for (const name of HOLD_NAMES) {
      const got = drawn(null, [sessionOf(HOLDS[name].frame)]);
      expect([got.level, got.limited, got.lines], name).toEqual(['Authority unavailable', String(name === 'renewal-stopped'), [HOLDS[name].free]]);
    }
  });
});

describe('the Waiting view and the ladder, under both causes', () => {
  const BOTH = [['the generation cause', [GENERATION]], ['the safeguard', [PROBES]], ['the safeguard first', [PROBES, GENERATION]],
    ['the generation cause first, which the server does not send', [GENERATION, PROBES]]] as const;
  for (const [name, rows] of BOTH) it(`${name}: each cause that binds is named, once, and no word tells when Chat ends`, () => {
    const generation = has(rows, 'generation-degraded'); const probes = has(rows, 'probes-failed-twice'); const read = { state: 'answered', value: level(rows) } as never;
    useOverlordStore.setState({ ladder: read });
    const waiting = render(createElement(DecisionAuthority)).container.textContent ?? '';
    expect(waiting).toBe(`Chat only · Discuss here, then decide in the original control.${generation ? ` ${CAUSE_LINE}.` : ''}${probes ? ' Renewal checks failed.' : ''}Review authority `);
    // "it holds the rung at" is said of safeguards only: the generation cause is a condition, with nothing to clear.
    expect(latchHoldsOf(read)).toEqual(probes ? [{ cause: 'probes-failed-twice', text: 'Its probes failed twice after a renewal: it holds the rung at Chat.' }] : []);
    cleanup();
    const ladder = render(createElement(LadderPart, { doors: { door: null, said: null, busy: false } as unknown as LadderDoors })).container;
    expect([...ladder.querySelectorAll('[data-binding]')].map((e) => e.getAttribute('data-binding'))).toEqual(rows.map((r) => r.cause));
    expect([waiting, ladder.textContent, ...latchHoldsOf(read).map((l) => l.text)].join(' ')).not.toMatch(WHEN_CHAT_ENDS);
    // The Renew now row names the first cause that binds, where the operator's own rung is Chat.
    const row = { kind: 'not-restored', why: { kind: 'rung', ladder: { ...level(rows), operatorRung: 'chat' } } } as unknown as Parameters<typeof renewLine>[1];
    expect(renewLine(null, row)!.text).toBe(`Not restored · ${rows[0] === PROBES ? 'Its probes failed twice after a renewal' : CAUSE_LINE} still binds the Overlord's rung`);
  });
});
