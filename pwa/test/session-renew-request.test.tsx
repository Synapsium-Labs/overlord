// Renew now for the Overlord (wave 410; spec `docs/superpowers/specs/2026-12-21-overlord-renew-control-design.md`): the
// ordinary tests beside the slice's Promise cases (`session-renew-control.test.ts`), one per case the wave's brief names. Each
// was shown red against its named broken version (the PR body lists them). The page is the session screen's composition, the
// renew door and the Overlord's reads are `vi.fn`s put back after each case, and nothing renews. Fixture ids only.
import { createElement, Fragment } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ToastHost } from '@overlord/ui';
import { reviveFleetSession, type FleetSession } from '../../shared/api';
import type { Binding, LadderWire, Rung } from '../../shared/overlord-ladder';
import { NOT_VERIFIED_WORDS, sessionGenerationOf, sessionNotVerifiedOf } from '../../shared/sessionGeneration';
import { api } from '../src/lib/api';
import { ApiError } from '../src/lib/apiError';
import { CommandLayer } from '../src/command/CommandLayer';
import { SessionFlows } from '../src/session/SessionFlows';
import { SessionHeader, useSessionHeaderView, type SessionHeaderProps } from '../src/session/SessionHeader';
import { OverviewSections } from '../src/inspector/OverviewSections';
import { useOverlordStore } from '../src/stores/overlord';
import { beginRenew, renewRowNow, settleRenew, useRenewRequests } from '../src/session/renewRequestStore';
import { observeRenew, renewPressedOf, renewRowOf, type RenewRequest } from '../src/session/renewRequest';
import { generationLine, renewLine } from '../src/session/generationWords';
import { clockOf } from '../src/overlord/readinessWords';
import { RENEW_NOW_SHADOW_TEXT } from '../src/lib/refusalWords';

const REAL = { renewNow: api.renewNow, serverCaps: api.serverCaps, overlordLadder: api.overlordLadder,
  overlordDesignation: api.overlordDesignation, overlordReadiness: api.overlordReadiness };

afterEach(() => {
  cleanup();
  Object.assign(api, REAL);
  useRenewRequests.setState({ bySession: {} });
  useOverlordStore.setState({ caps: { state: 'loading' }, designation: { state: 'loading' }, ladder: { state: 'loading' },
    readiness: { state: 'loading' }, ladderSeq: 0 });
});

const row = (id: string, role: string, generation: Record<string, unknown>): FleetSession =>
  reviveFleetSession({ id, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w', status: 'idle',
    dialogPending: false, ultracode: false, role, generation: { kind: 'live', term: 1, n: 5, due: { kind: 'none' }, ...generation } })!;

const Card = (p: SessionHeaderProps) => createElement(OverviewSections, { view: useSessionHeaderView(p) });
const page = (s: FleetSession) => {
  const header: SessionHeaderProps = { session: s, status: 'idle', statusUpdatedAt: null, onInterrupt: vi.fn(), onBack: vi.fn() };
  const actions = { changeModel: vi.fn(), changeEffort: vi.fn(), openHistory: vi.fn(), moveAccount: vi.fn(), archive: vi.fn(),
    restore: vi.fn(), openTerminal: vi.fn(), reapWorkspace: vi.fn() };
  return createElement(Fragment, null, createElement(ToastHost), createElement(CommandLayer, { openNewSession: vi.fn() }),
    createElement(SessionFlows, { session: s, actions }, createElement(SessionHeader, header), createElement(Card, header)));
};

const renewRow = () => document.querySelector<HTMLButtonElement>('[data-section="overview"] button[data-command="session-renew"]');
const rowWords = () => {
  const r = renewRow();
  const described = (r?.getAttribute('aria-describedby') ?? '').split(' ').filter((x) => x !== '')
    .map((x) => document.getElementById(x)?.textContent ?? '');
  return [r?.textContent ?? '', ...described].join(' ');
};
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const press = async () => {
  const r = renewRow();
  if (r !== null) fireEvent.click(r);
  await settle();
};
/** Open the palette, choose Renew now if it is listed, and close the palette again (an Escape), so the next open rebuilds its
 *  list. */
const pressFromPalette = async () => {
  fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
  const option = screen.queryByRole('option', { name: /Renew now/ });
  if (option !== null) fireEvent.click(option);
  await settle();
  if (screen.queryByRole('listbox') !== null) fireEvent.keyDown(document.body, { key: 'Escape' });
};
const noErrorToast = () => expect(document.querySelector('[role="alert"]')).toBeNull();

const cause = (name: string, kind: 'latch' | 'condition', cap: Rung): Binding => ({ cause: name, kind, cap, reading: 'standing', known: true });
const ladder = (operatorRung: Rung, effectiveRung: Rung, binding: ReadonlyArray<Binding> = []): LadderWire => ({ ok: true,
  operatorRung, operatorRungSource: 'set', effectiveRung, binding,
  latches: binding.filter((b) => b.kind === 'latch')
    .map((b) => ({ cause: b.cause, cap: b.cap, raisedAt: 1, detail: '', known: b.known, narrowing: { state: 'done' } })),
  conditions: binding.filter((b) => b.kind === 'condition')
    .map((b) => ({ cause: b.cause, reading: 'standing', effect: { kind: 'cap', cap: b.cap } })),
  readBy: [], lastChange: null, rungs: [] });
/** The ladder as the store itself reads it: the word advertised, then one call of the ladder door. */
const readLadder = async (answer: LadderWire | Error) => {
  api.overlordLadder = vi.fn<typeof api.overlordLadder>(() => (answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)));
  await act(async () => { await useOverlordStore.getState().readAll(); });
};
const ladderDown = () => { api.overlordLadder = vi.fn<typeof api.overlordLadder>(() => Promise.reject(new Error('ladder unreachable'))); };
const overlordReads = () => {
  api.serverCaps = vi.fn<typeof api.serverCaps>(() => Promise.resolve({ caps: ['overlord-v1'] }));
  api.overlordDesignation = vi.fn<typeof api.overlordDesignation>(() => Promise.reject(new Error('not read in this case')));
  api.overlordReadiness = vi.fn<typeof api.overlordReadiness>(() => Promise.reject(new Error('not read in this case')));
};
const recorded = () => vi.fn<typeof api.renewNow>(() => Promise.resolve({ ok: true, id: 1, shadow: false }));

describe('the request the server holds is read by its reason alone, never its class', () => {
  it('an operator due of either class reads Requested and sends nothing; another trigger of either class does not', async () => {
    const door = recorded();
    api.renewNow = door;
    // `hard` is the class the server sends (`renewalDue.ts`'s TRIGGER_CLASS.operator); `soft` must read the same.
    for (const cls of ['hard', 'soft'] as const) {
      const view = render(page(row(`lane-a-project-a-op-${cls}`, 'coordinator', { due: { kind: 'due', why: 'operator', cls } })));
      expect(rowWords(), cls).toMatch(/Requested/);
      expect(renewRow(), cls).toBeDisabled();
      await press();
      await pressFromPalette();
      expect(door, cls).not.toHaveBeenCalled();
      view.unmount();
    }
    for (const [why, cls] of [['hard-cap', 'hard'], ['two-compactions', 'soft']] as const) {
      const view = render(page(row(`lane-a-project-a-${why}`, 'coordinator', { due: { kind: 'due', why, cls } })));
      expect(rowWords(), why).not.toMatch(/Requested/);
      expect(renewRow(), why).not.toBeDisabled();
      view.unmount();
    }
    // On a degraded generation the standing due is no waiting request: the phase decides.
    render(page(row('lane-a-project-a-op-degraded', 'coordinator', { phase: 'degraded', due: { kind: 'due', why: 'operator', cls: 'hard' } })));
    expect(rowWords()).not.toMatch(/Requested/);
    expect(renewRow()).not.toBeDisabled();
  });
});

describe('the palette for the Overlord', () => {
  it('sends nothing while the Overlord\'s request waits for the verifying read, and sends again once it is decided', async () => {
    overlordReads();
    const door = recorded();
    api.renewNow = door;
    await readLadder(new Error('ladder unreachable'));
    const o = 'overlord-a1b2c3d4';
    const view = render(page(row(o, 'overlord', { n: 5 })));
    await pressFromPalette();
    expect(door).toHaveBeenCalledTimes(1);
    ladderDown();
    view.rerender(page(row(o, 'overlord', { n: 6 })));
    // The generation reads live and has advanced: only the verifying read is missing.
    expect(sessionGenerationOf(row(o, 'overlord', { n: 6 })).kind).toBe('live');
    expect(rowWords()).toMatch(/Requested/);
    await pressFromPalette();
    await pressFromPalette();
    expect(door).toHaveBeenCalledTimes(1);
    await readLadder(ladder('full', 'full'));
    expect(rowWords()).toMatch(/Renewed/);
    await pressFromPalette();
    expect(door).toHaveBeenCalledTimes(2);
  });
});

describe('the redraw after the verifying read', () => {
  it('a new Overlord frame keeps the outcome and does not snap back to Requested', async () => {
    overlordReads();
    api.renewNow = recorded();
    await readLadder(new Error('ladder unreachable'));
    const o = 'overlord-b1c2d3e4';
    const view = render(page(row(o, 'overlord', { n: 5 })));
    await press();
    ladderDown();
    view.rerender(page(row(o, 'overlord', { n: 6 })));
    await readLadder(ladder('full', 'full'));
    expect(rowWords()).toMatch(/Renewed/);
    // The same generation drawn again, and drawn with another reading beside it.
    for (const g of [{ n: 6 }, { n: 6, headroom: { kind: 'measured', fraction: 0.1, row: 'hard-cap' } }, { n: 6 }]) {
      view.rerender(page(row(o, 'overlord', g)));
      await settle();
      expect(rowWords(), JSON.stringify(g)).toMatch(/Renewed/);
      expect(rowWords(), JSON.stringify(g)).not.toMatch(/Requested/);
      expect(renewRow(), JSON.stringify(g)).not.toBeDisabled();
    }
    // A Not restored outcome is kept through a redraw too.
    await readLadder(ladder('full', 'chat', [cause('generation-degraded', 'condition', 'chat')]));
    view.rerender(page(row(o, 'overlord', { n: 6 })));
    await settle();
    expect(rowWords()).toMatch(/Not restored/);
    expect(rowWords()).not.toMatch(/Requested/);
  });
});

describe('renew-pending in the palette', () => {
  it('after a renew-pending answer, the palette reopened sends nothing more', async () => {
    const first = recorded();
    api.renewNow = first;
    const a = 'lane-a-project-a-pa';
    const b = 'lane-a-project-a-pb';
    const view = render(page(row(a, 'coordinator', {})));
    await pressFromPalette();
    expect(first).toHaveBeenCalledTimes(1);
    const second = vi.fn<typeof api.renewNow>(() => Promise.reject(new ApiError(409, { ok: false, error: 'renew-pending' })));
    api.renewNow = second;
    view.rerender(page(row(b, 'coordinator', {})));
    await pressFromPalette();
    expect(second).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledWith(b);
    noErrorToast();
    expect(rowWords()).toMatch(/Requested/);
    await pressFromPalette();
    await pressFromPalette();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
  });
});

describe('the Overlord\'s row answered shadow, refused or renew-pending', () => {
  it('shadow and a refusal leave Renew now offered; renew-pending reads Requested and is no error', async () => {
    overlordReads();
    const shadow = vi.fn<typeof api.renewNow>(() => Promise.resolve({ ok: true, id: 2, shadow: true }));
    const refused = vi.fn<typeof api.renewNow>(() => Promise.reject(new ApiError(409, { ok: false, error: 'renew-not-long-lived' })));
    for (const [id, call] of [['overlord-c1d2e3f4', shadow], ['overlord-d1e2f3a4', refused]] as const) {
      api.renewNow = call;
      const view = render(page(row(id, 'overlord', {})));
      await press();
      expect(call, id).toHaveBeenCalledTimes(1);
      expect(rowWords(), id).not.toMatch(/Requested/);
      expect(renewRow(), id).not.toBeDisabled();
      await press();
      expect(call, id).toHaveBeenCalledTimes(2);
      view.unmount();
    }
    const pending = vi.fn<typeof api.renewNow>(() => Promise.reject(new ApiError(409, { ok: false, error: 'renew-pending' })));
    api.renewNow = pending;
    render(page(row('overlord-e1f2a3b4', 'overlord', {})));
    await press();
    noErrorToast();
    expect(rowWords()).toMatch(/Requested/);
    expect(renewRow()).toBeDisabled();
    await press();
    await pressFromPalette();
    expect(pending).toHaveBeenCalledTimes(1);
  });
});

describe('a kept ladder with a latch', () => {
  it('is never an outcome before the walk, nor on the advance: only a read after the advance decides', async () => {
    overlordReads();
    api.renewNow = recorded();
    // The store keeps an answer with a latch from before the press.
    await readLadder(ladder('full', 'chat', [cause('probes-failed-twice', 'latch', 'chat')]));
    const o = 'overlord-f1a2b3c4';
    const view = render(page(row(o, 'overlord', { n: 5 })));
    expect(rowWords()).not.toMatch(/Not restored|Renewed/);
    await press();
    for (const g of [{ n: 5 }, { n: 5, phase: 'renewing' }, { n: 6, phase: 'renewing' }]) {
      view.rerender(page(row(o, 'overlord', g)));
      expect(rowWords(), JSON.stringify(g)).not.toMatch(/Not restored|Renewed/);
      expect(rowWords(), JSON.stringify(g)).toMatch(/Requested/);
    }
    ladderDown();
    view.rerender(page(row(o, 'overlord', { n: 6 })));
    await settle();
    expect(rowWords()).not.toMatch(/Not restored|Renewed/);
    expect(renewRow()).toBeDisabled();
    await readLadder(ladder('full', 'chat', [cause('probes-failed-twice', 'latch', 'chat')]));
    expect(rowWords()).toMatch(/Not restored/);
    expect(rowWords()).toMatch(/chat-only/);
  });
});

describe('the newest ladder answer decides', () => {
  it('a held read then a restored one reads Renewed; a later condition reads Not restored again', async () => {
    overlordReads();
    api.renewNow = recorded();
    await readLadder(new Error('ladder unreachable'));
    const o = 'overlord-a2b3c4d5';
    const view = render(page(row(o, 'overlord', { n: 5 })));
    await press();
    ladderDown();
    view.rerender(page(row(o, 'overlord', { n: 6 })));
    await readLadder(ladder('full', 'chat', [cause('generation-degraded', 'condition', 'chat')]));
    expect(rowWords()).toMatch(/Not restored/);
    await readLadder(ladder('full', 'full'));
    expect(rowWords()).toMatch(/Renewed/);
    expect(rowWords()).not.toMatch(/Not restored/);
    // Read as a standing condition of the row (the slice's requirement, "Renewed only once ... its effective rung equals the
    // operator's chosen rung with no binding cause; otherwise Not restored"): a later cause that binds the rung says so.
    await readLadder(ladder('full', 'advise', [cause('shared-user', 'condition', 'advise')]));
    expect(rowWords()).toMatch(/Not restored/);
    expect(rowWords()).not.toMatch(/Renewed/);
    await readLadder(ladder('full', 'full'));
    expect(rowWords()).toMatch(/Renewed/);
  });
});

describe('the verifying read and what a decided request does next', () => {
  it('the advance itself reads the ladder: no read by hand, and the answer to it decides', async () => {
    overlordReads();
    api.renewNow = recorded();
    await readLadder(new Error('ladder unreachable'));
    const o = 'overlord-b2c3d4e5';
    const view = render(page(row(o, 'overlord', { n: 5 })));
    await press();
    const verifying = vi.fn<typeof api.overlordLadder>(() => Promise.resolve(ladder('full', 'full')));
    api.overlordLadder = verifying;
    view.rerender(page(row(o, 'overlord', { n: 6 })));
    await settle();
    await settle();
    expect(verifying).toHaveBeenCalledTimes(1);
    expect(rowWords()).toMatch(/Renewed/);
  });

  it('an effective rung below the chosen one reads Not restored even when no cause is listed', async () => {
    overlordReads();
    api.renewNow = recorded();
    await readLadder(new Error('ladder unreachable'));
    const o = 'overlord-c2d3e4f5';
    const view = render(page(row(o, 'overlord', { n: 5 })));
    await press();
    ladderDown();
    view.rerender(page(row(o, 'overlord', { n: 6 })));
    await readLadder(ladder('full', 'advise'));
    expect(rowWords()).toMatch(/Not restored/);
    expect(rowWords()).not.toMatch(/Renewed/);
  });

  it('a decided request ends on the next walk or generation, and a degraded frame after it reads Not restored', async () => {
    api.renewNow = recorded();
    const c = 'lane-a-project-a-decided';
    const view = render(page(row(c, 'coordinator', { n: 5 })));
    await press();
    view.rerender(page(row(c, 'coordinator', { n: 6 })));
    await settle();
    expect(rowWords()).toMatch(/Renewed/);
    // The renewed generation then reported degraded: the renewal did not hold.
    view.rerender(page(row(c, 'coordinator', { n: 6, phase: 'degraded', stoppedAt: 'card-not-read' })));
    await settle();
    expect(rowWords()).toMatch(/Not restored/);
    view.unmount();
    useRenewRequests.setState({ bySession: {} });
    for (const later of [{ n: 6, phase: 'renewing' }, { n: 7 }]) {
      const v = render(page(row(c, 'coordinator', { n: 5 })));
      await press();
      v.rerender(page(row(c, 'coordinator', { n: 6 })));
      await settle();
      expect(rowWords(), JSON.stringify(later)).toMatch(/Renewed/);
      v.rerender(page(row(c, 'coordinator', later)));
      await settle();
      expect(rowWords(), JSON.stringify(later)).not.toMatch(/Renewed|Requested|Not restored/);
      expect(renewRow(), JSON.stringify(later)).not.toBeDisabled();
      v.unmount();
      useRenewRequests.setState({ bySession: {} });
    }
  });
});

describe('the wait on a Requested row', () => {
  it('says that renewal waits and why while the row reads Requested', async () => {
    api.renewNow = recorded();
    const until = Date.now() + 60 * 60_000;
    const h = 'lane-a-project-a-wait-h';
    const view = render(page(row(h, 'coordinator', { holdOff: { until } })));
    await press();
    expect(rowWords()).toMatch(/Requested/);
    expect(rowWords()).toMatch(/held off/i);
    expect(rowWords()).toMatch(/wait/i);
    expect(rowWords()).not.toMatch(/renewing|in flight|under way/i);
    view.unmount();
    const d = 'lane-a-project-a-wait-d';
    const due = render(page(row(d, 'coordinator', {})));
    await press();
    due.rerender(page(row(d, 'coordinator', { due: { kind: 'due', why: 'hard-cap', cls: 'hard' } })));
    expect(rowWords()).toMatch(/Requested/);
    expect(rowWords()).toMatch(/waiting to start/);
    expect(rowWords()).not.toMatch(/renewing|in flight|under way/i);
  });
});

describe('the wire reader of the two new fields', () => {
  it('reads a hold-off and a known step; a malformed one, or a word this build does not know, is left out', () => {
    const g = (o: Record<string, unknown>) => sessionGenerationOf({ generation: { kind: 'live', term: 1, n: 5, ...o } });
    expect(g({ holdOff: { until: 1_800_000_000_000 } })).toMatchObject({ holdOff: { until: 1_800_000_000_000 }, stoppedAt: null });
    expect(g({ phase: 'degraded', stoppedAt: 'card-not-read' })).toMatchObject({ phase: 'degraded', stoppedAt: 'card-not-read', holdOff: null });
    for (const holdOff of [{ until: -1 }, { until: 'soon' }, { until: 1.5 }, 'later', null]) {
      expect(g({ holdOff }), JSON.stringify(holdOff)).toMatchObject({ kind: 'live', holdOff: null });
    }
    for (const stoppedAt of ['a-later-step', 7, 'toString']) {
      expect(g({ phase: 'degraded', stoppedAt }), JSON.stringify(stoppedAt)).toMatchObject({ kind: 'live', stoppedAt: null });
    }
  });
});

// Fix round 1 of review 6536. On b2eaf0a4 the F2 and F3 cases, the F7 case and the F12 and F6 word cases below were red; the
// F8 guards and the hold-off title case were green there (they pin mutants the first build's cases let survive, not a change).
// Fix round 2 of review 6537 changed two F3 cases where its G1 ruling reverses them (the door, not a frame, decides a press).
describe('a request the server does not hold ends, and Renew now is offered again (F2, F3)', () => {
  it('a press mid-walk that then reads live on the same number, with nothing due, ends with no outcome', async () => {
    const door = recorded();
    api.renewNow = door;
    const c = 'lane-a-project-a-midwalk';
    // The walk is carded (`renewing`): the door answers ok, and the lane passes the request over.
    const view = render(page(row(c, 'coordinator', { n: 5, phase: 'renewing' })));
    expect(renewRow()).not.toBeDisabled();
    await press();
    expect(door).toHaveBeenCalledTimes(1);
    expect(rowWords()).toMatch(/Requested/);
    view.rerender(page(row(c, 'coordinator', { n: 5 })));
    await settle();
    expect(rowWords()).not.toMatch(/Requested|Renewed|Not restored/);
    expect(renewRow()).not.toBeDisabled();
    // Drawn again after a switch away, it stays ended.
    view.unmount();
    render(page(row(c, 'coordinator', { n: 5 })));
    expect(rowWords()).not.toMatch(/Requested/);
    await press();
    expect(door).toHaveBeenCalledTimes(2);
  });

  it('a press during draining whose walk goes back to active ends; the standing due keeps it Requested until then', async () => {
    api.renewNow = recorded();
    const c = 'lane-a-project-a-draining';
    const view = render(page(row(c, 'coordinator', { n: 5, phase: 'renewing' })));
    await press();
    // The server still holds a request on the same number: Requested.
    view.rerender(page(row(c, 'coordinator', { n: 5, due: { kind: 'due', why: 'operator', cls: 'hard' } })));
    await settle();
    expect(rowWords()).toMatch(/Requested/);
    expect(renewRow()).toBeDisabled();
    view.rerender(page(row(c, 'coordinator', { n: 5 })));
    await settle();
    expect(rowWords()).not.toMatch(/Requested/);
    expect(renewRow()).not.toBeDisabled();
  });

  it('a press on a live frame whose walk is seen and goes back to active on the same number ends', async () => {
    api.renewNow = recorded();
    const c = 'lane-a-project-a-walk-back';
    const view = render(page(row(c, 'coordinator', { n: 5 })));
    await press();
    for (const g of [{ n: 5, due: { kind: 'due', why: 'operator', cls: 'hard' } }, { n: 5, phase: 'renewing' }]) {
      view.rerender(page(row(c, 'coordinator', g)));
      await settle();
      expect(rowWords(), JSON.stringify(g)).toMatch(/Requested/);
    }
    view.rerender(page(row(c, 'coordinator', { n: 5 })));
    await settle();
    expect(rowWords()).not.toMatch(/Requested/);
    expect(renewRow()).not.toBeDisabled();
  });

  it('a second press in shadow answered renew-pending ends on the shadow frame, and says no shadow sentence (G1)', async () => {
    const shadow = vi.fn<typeof api.renewNow>(() => Promise.resolve({ ok: true, id: 3, shadow: true }));
    api.renewNow = shadow;
    const c = 'lane-a-project-a-shadow-twice';
    const view = render(page(row(c, 'coordinator', { n: 5, lane: 'shadow' })));
    await press();
    expect(rowWords()).not.toMatch(/Requested/);
    const pending = vi.fn<typeof api.renewNow>(() => Promise.reject(new ApiError(409, { ok: false, error: 'renew-pending' })));
    api.renewNow = pending;
    view.rerender(page(row(c, 'coordinator', { n: 5, lane: 'shadow' })));
    const toastsBefore = screen.getAllByText(RENEW_NOW_SHADOW_TEXT).length;
    await press();
    expect(pending).toHaveBeenCalledTimes(1);
    expect(rowWords()).not.toMatch(/Requested/);
    expect(renewRow()).not.toBeDisabled();
    noErrorToast();
    // A renew-pending answer names no mode: only the door's own shadow answer says that nothing renews (review 6537 G1).
    expect(screen.getAllByText(RENEW_NOW_SHADOW_TEXT).length).toBe(toastsBefore);
  });

  it('in shadow a stored operator due is no request held: Renew now stays offered and the due says it is recorded', async () => {
    const door = recorded();
    api.renewNow = door;
    const c = 'lane-a-project-a-to-shadow';
    // In shadow an operator due is recorded only: no request is held, and Renew now stays offered.
    render(page(row(c, 'coordinator', { n: 5, lane: 'shadow', due: { kind: 'due', why: 'operator', cls: 'hard' } })));
    await settle();
    expect(rowWords()).not.toMatch(/Requested/);
    expect(rowWords()).toMatch(/recorded in shadow/);
    expect(renewRow()).not.toBeDisabled();
    await press();
    expect(door).toHaveBeenCalledTimes(1);
  });

  it('a request pressed on a renewing frame ends on a live frame of the same number, even unseen in between', () => {
    const pressedOn = sessionGenerationOf(row('lane-a-project-a-pure', 'coordinator', { n: 5, phase: 'renewing' }));
    const pressed = renewPressedOf(pressedOn)!;
    const waiting: RenewRequest = { kind: 'waiting', press: 1, pressed, door: 'live', walked: false, inFlight: false };
    const live = sessionGenerationOf(row('lane-a-project-a-pure', 'coordinator', { n: 5 }));
    expect(observeRenew(waiting, live, false, 0).next).toBeNull();
    // Pressed on a live frame with no walk seen, the same frame keeps it: the lane has not answered yet.
    const onLive: RenewRequest = { ...waiting, pressed: renewPressedOf(live)! };
    expect(observeRenew(onLive, live, false, 0).next).toBe(onLive);
  });
});

// Fix round 2 of review 6537. A frame's `lane` is the mode at the lane's last pass (up to a period old); the renew door reads
// the row when it is pressed. Each case below is red on e6c4df6bc7, but one: the answer whose body cannot be read pins a
// branch this round added, and e6c4df6bc7 answered it the same by ending every waiting request on a shadow frame.
describe('the door\'s answer, not a frame\'s lane, is the authority for a press (G1)', () => {
  it('a press answered live on a frame still from the shadow pass reads Requested and stays so, through the walk', async () => {
    const door = recorded();
    api.renewNow = door;
    const c = 'lane-a-project-a-just-armed';
    // The row was armed after the lane's last pass: the frame still says shadow, the door records the press live.
    const view = render(page(row(c, 'coordinator', { n: 5, lane: 'shadow' })));
    await press();
    expect(door).toHaveBeenCalledTimes(1);
    expect(rowWords()).toMatch(/Requested/);
    expect(renewRow()).toBeDisabled();
    view.rerender(page(row(c, 'coordinator', { n: 5, lane: 'shadow' })));
    await settle();
    expect(rowWords()).toMatch(/Requested/);
    expect(renewRow()).toBeDisabled();
    // The next pass reads the request: the walk starts.
    view.rerender(page(row(c, 'coordinator', { n: 5, phase: 'renewing', lane: 'live' })));
    await settle();
    expect(rowWords()).toMatch(/Requested/);
    expect(renewRow()).toBeDisabled();
    await press();
    await pressFromPalette();
    expect(door).toHaveBeenCalledTimes(1);
    // And its outcome is this press's own.
    view.rerender(page(row(c, 'coordinator', { n: 6, lane: 'live' })));
    await settle();
    expect(rowWords()).toMatch(/Renewed/);
  });

  it('a renew-pending answer while the frame still reads shadow says no shadow sentence', async () => {
    const pending = vi.fn<typeof api.renewNow>(() => Promise.reject(new ApiError(409, { ok: false, error: 'renew-pending' })));
    api.renewNow = pending;
    render(page(row('lane-a-project-a-pending-stale', 'coordinator', { n: 5, lane: 'shadow' })));
    await press();
    expect(pending).toHaveBeenCalledTimes(1);
    noErrorToast();
    expect(screen.queryByText(RENEW_NOW_SHADOW_TEXT)).toBeNull();
  });

  it('an answer whose body cannot be read names no mode: the frame\'s lane decides it', async () => {
    const unreadable = vi.fn<typeof api.renewNow>(() => Promise.resolve('unreadable' as const));
    api.renewNow = unreadable;
    const c = 'lane-a-project-a-unreadable';
    const view = render(page(row(c, 'coordinator', { n: 5 })));
    await press();
    expect(rowWords()).toMatch(/Requested/);
    view.rerender(page(row(c, 'coordinator', { n: 5, lane: 'shadow' })));
    await settle();
    expect(rowWords()).not.toMatch(/Requested/);
    expect(renewRow()).not.toBeDisabled();
  });

  it('the frame\'s lane ends only a request whose door named no mode: not one unanswered, not one answered live', () => {
    const live = sessionGenerationOf(row('lane-a-project-a-door', 'coordinator', { n: 5 }));
    const shadowFrame = sessionGenerationOf(row('lane-a-project-a-door', 'coordinator', { n: 5, lane: 'shadow' }));
    const base: RenewRequest = { kind: 'waiting', press: 1, pressed: renewPressedOf(live)!, door: 'sent', walked: false, inFlight: false };
    expect(observeRenew(base, shadowFrame, false, 0).next).toBe(base);
    const answeredLive: RenewRequest = { ...base, door: 'live' };
    expect(observeRenew(answeredLive, shadowFrame, false, 0).next).toBe(answeredLive);
    expect(observeRenew({ ...base, door: 'pending' }, shadowFrame, false, 0).next).toBeNull();
  });
});

describe('degraded and advanced are decided before the lane\'s mode (G2)', () => {
  it('a degraded generation first seen on a shadow frame reads Not restored', async () => {
    api.renewNow = recorded();
    const c = 'lane-a-project-a-lowered';
    const view = render(page(row(c, 'coordinator', { n: 5 })));
    await press();
    expect(rowWords()).toMatch(/Requested/);
    // The row was lowered mid-walk: the old conversation had ended, so the pass degrades the generation and samples shadow.
    view.rerender(page(row(c, 'coordinator', { n: 5, phase: 'degraded', lane: 'shadow' })));
    await settle();
    expect(rowWords()).toMatch(/Not restored/);
  });

  it('an advanced, live generation first seen on a shadow frame reads Renewed', async () => {
    api.renewNow = recorded();
    const c = 'lane-a-project-a-advanced-shadow';
    const view = render(page(row(c, 'coordinator', { n: 5 })));
    await press();
    view.rerender(page(row(c, 'coordinator', { n: 6, lane: 'shadow' })));
    await settle();
    expect(rowWords()).toMatch(/Renewed/);
  });

  it('the order holds where the frame decides: a request the door named no mode for is decided before it is ended', () => {
    const live = sessionGenerationOf(row('lane-a-project-a-order', 'coordinator', { n: 5 }));
    const waiting: RenewRequest = { kind: 'waiting', press: 1, pressed: renewPressedOf(live)!, door: 'pending', walked: false, inFlight: false };
    const degraded = sessionGenerationOf(row('lane-a-project-a-order', 'coordinator', { n: 5, phase: 'degraded', lane: 'shadow' }));
    expect(observeRenew(waiting, degraded, false, 0).next).toEqual({ kind: 'stopped', press: 1 });
    const advanced = sessionGenerationOf(row('lane-a-project-a-order', 'coordinator', { n: 6, lane: 'shadow' }));
    expect(observeRenew(waiting, advanced, false, 0).next).toEqual({ kind: 'renewed', press: 1, term: 1, n: 6 });
  });
});

describe('the request the server holds outranks a local outcome (F7)', () => {
  it('a new operator due after a local Renewed reads Requested, with Renew now disabled', async () => {
    const door = recorded();
    api.renewNow = door;
    const c = 'lane-a-project-a-again';
    const view = render(page(row(c, 'coordinator', { n: 5 })));
    await press();
    view.rerender(page(row(c, 'coordinator', { n: 6 })));
    await settle();
    expect(rowWords()).toMatch(/Renewed/);
    view.rerender(page(row(c, 'coordinator', { n: 6, due: { kind: 'due', why: 'operator', cls: 'hard' } })));
    await settle();
    expect(rowWords()).toMatch(/Requested/);
    expect(rowWords()).not.toMatch(/Renewed/);
    expect(renewRow()).toBeDisabled();
    await press();
    await pressFromPalette();
    expect(door).toHaveBeenCalledTimes(1);
  });
});

describe('the guards a mutant survived before (F8)', () => {
  it('an answer of an earlier press never ends a later one', () => {
    const s = row('lane-a-project-a-presses', 'coordinator', { n: 5 });
    const first = beginRenew(s)!;
    settleRenew(s.id, first, 'ended');
    const second = beginRenew(s)!;
    expect(second).not.toBe(first);
    settleRenew(s.id, first, 'ended');
    expect(renewRowNow(s)).toEqual({ kind: 'requested' });
    settleRenew(s.id, second, 'ended');
    expect(renewRowNow(s)).toEqual({ kind: 'none' });
  });

  it('a Not restored ends once the generation no longer reads degraded', async () => {
    api.renewNow = recorded();
    const c = 'lane-a-project-a-stopped';
    const view = render(page(row(c, 'coordinator', { n: 5 })));
    await press();
    view.rerender(page(row(c, 'coordinator', { n: 5, phase: 'degraded', stoppedAt: 'checks-failed' })));
    await settle();
    expect(rowWords()).toMatch(/Not restored/);
    view.rerender(page(row(c, 'coordinator', { n: 5 })));
    await settle();
    expect(rowWords()).not.toMatch(/Not restored|Requested|Renewed/);
  });

  it('a new term is an advance, whatever its number', async () => {
    api.renewNow = recorded();
    const c = 'lane-a-project-a-term';
    const view = render(page(row(c, 'coordinator', { term: 1, n: 5 })));
    await press();
    view.rerender(page(row(c, 'coordinator', { term: 2, n: 1 })));
    await settle();
    expect(rowWords()).toMatch(/Renewed/);
  });

  it('one failed ladder read after an outcome keeps the outcome: it never turns back to Requested', async () => {
    overlordReads();
    api.renewNow = recorded();
    await readLadder(new Error('ladder unreachable'));
    const o = 'overlord-b3c4d5e6';
    const view = render(page(row(o, 'overlord', { n: 5 })));
    await press();
    ladderDown();
    view.rerender(page(row(o, 'overlord', { n: 6 })));
    await readLadder(ladder('full', 'full'));
    expect(rowWords()).toMatch(/Renewed/);
    await readLadder(new Error('ladder unreachable'));
    expect(useOverlordStore.getState().ladder.state).toBe('stale');
    expect(rowWords()).toMatch(/Renewed/);
    expect(rowWords()).not.toMatch(/Requested/);
  });
});

describe('the words of a due in shadow, of a later cause, and of a due under a hold-off (F12, F6, F8)', () => {
  it('in shadow a stored due says it is recorded in shadow, never that it waits to start', async () => {
    render(page(row('lane-a-project-a-shadow-due', 'coordinator', { n: 5, lane: 'shadow', due: { kind: 'due', why: 'hard-cap', cls: 'hard' } })));
    expect(rowWords()).toMatch(/shadow/);
    expect(rowWords()).not.toMatch(/waiting to start|has not started/);
    // Live, the same due still says it waits to start (the slice's case S114 reads that too).
    const live = generationLine(sessionGenerationOf(row('x', 'coordinator', { n: 5, lane: 'live', due: { kind: 'due', why: 'hard-cap', cls: 'hard' } })));
    expect(live?.text).toMatch(/waiting to start/);
  });

  it('a later cause says normal operation is not restored now, and does not blame the renewal', async () => {
    overlordReads();
    api.renewNow = recorded();
    await readLadder(new Error('ladder unreachable'));
    const o = 'overlord-c3d4e5f6';
    const view = render(page(row(o, 'overlord', { n: 5 })));
    await press();
    ladderDown();
    view.rerender(page(row(o, 'overlord', { n: 6 })));
    await readLadder(ladder('full', 'full'));
    expect(rowWords()).toMatch(/Renewed/);
    await readLadder(ladder('full', 'chat', [cause('shared-user', 'condition', 'chat')]));
    expect(rowWords()).toMatch(/Not restored/);
    expect(rowWords()).toMatch(/not restored now/);
    expect(rowWords()).not.toMatch(/renewal did not restore/);
  });

  it('a due under a standing hold-off says both, and the title names the time the hold-off ends', () => {
    const until = Date.now() + 2 * 60 * 60_000;
    const line = generationLine(sessionGenerationOf(row('x', 'coordinator', { n: 5, holdOff: { until }, due: { kind: 'due', why: 'hard-cap', cls: 'hard' } })));
    expect(line?.text).toBe('Generation 5 · renewal due · renewal waits: held off');
    expect(line?.title).toContain(clockOf(until));
  });
});

// @promise OVD-S235
it('shows the current verification reason on reopen and drops stale reasons on a session or mark change', async () => {
  const visible = () => renewRow()?.querySelector('[data-generation]')?.textContent ?? '';
  const current = (why: string) => row('lane-a-current', 'coordinator', { notVerified: { why } });
  api.renewNow = recorded();
  const frame = (extra: Record<string, unknown>) => row('lane-a-manual', 'coordinator', extra);
  const manual = render(page(frame({})));
  await press();
  const advanced = { n: 6, notVerified: { why: 'nothing-fair' } };
  manual.rerender(page(frame(advanced)));
  await settle();
  expect(visible().match(/nothing fair/g)).toHaveLength(1);
  manual.rerender(page(frame({ ...advanced, phase: 'degraded', stoppedAt: 'probes' })));
  await settle();
  expect(rowWords()).toMatch(/stopped|not restored/i);
  expect(visible()).not.toMatch(/nothing fair/);
  manual.unmount();
  api.renewNow = recorded();
  const view = render(page(current('nothing-fair')));
  const first = visible();
  const spoken = document.querySelector('[data-section="overview"] [data-generation-spoken]')?.textContent;
  view.rerender(page(current('future-private-value')));
  const unknown = visible();
  view.rerender(page(row('lane-a-current', 'coordinator', {})));
  const cleared = visible();
  view.rerender(page(current('no-record')));
  const changed = visible();
  view.rerender(page(row('lane-a-other', 'coordinator', { n: 7 })));
  expect(visible()).toMatch(/generation 7/i);
  expect(visible()).not.toMatch(/verified|no record/i);
  expect(cleared).not.toMatch(/verified|not measured|renewed/i);
  expect(unknown).not.toMatch(/future-private-value|nothing fair/);
  expect(api.renewNow).not.toHaveBeenCalled();
  expect(first).toMatch(/not verified/i);
  expect(first.match(/not verified/gi)).toHaveLength(1);
  expect(first).toMatch(/nothing fair/);
  expect(spoken).toMatch(/nothing fair/);
  expect(unknown).toMatch(/check was not measured/);
  expect(changed).toMatch(/no record says/);
});

describe('a renewed session that is not verified (#5670)', () => {
  const frame = (o: Record<string, unknown> = {}) => ({ generation: { kind: 'live', term: 1, n: 6, ...o } });
  const [plain, marked] = [frame(), frame({ notVerified: { why: 'nothing-fair' } })];
  const step = (r: RenewRequest, s: ReturnType<typeof frame>, issued: number) =>
    observeRenew(r, sessionGenerationOf(s), true, issued, sessionNotVerifiedOf(s));
  const drawn = (r: RenewRequest | null, s: ReturnType<typeof frame>, seq: number, value: LadderWire | null) =>
    renewRowOf(r, sessionGenerationOf(s), { seq, value }, sessionNotVerifiedOf(s));

  it('an Overlord held at Chat for it reads not verified, and a later check that passes is judged on a new ladder answer', () => {
    const held = ladder('full', 'chat', [cause('renewal-incomplete', 'condition', 'chat')]);
    const asked: RenewRequest = { kind: 'verifying', press: 1, term: 1, n: 6, mark: 3 };
    const seen = step(asked, marked, 4);
    expect(seen).toEqual({ next: { ...asked, unverified: true }, readLadder: false });
    expect(drawn(seen.next, marked, 4, held)).toEqual({ kind: 'not-verified', why: 'nothing-fair' });
    // Verified now: the answer read while it was not is behind the mark, so it is not taken for a failed renewal.
    const verified = step(seen.next!, plain, 4);
    expect(verified).toEqual({ next: { ...asked, mark: 4 }, readLadder: true });
    expect(drawn(verified.next, plain, 4, held)).toEqual({ kind: 'requested' });
    expect(drawn(verified.next, plain, 5, ladder('full', 'full'))).toEqual({ kind: 'renewed', overlord: true });
  });

  it('says so for this request\'s renewal alone: with no request, a waiting one or a failed one, the row reads as before', () => {
    expect(drawn(null, marked, 1, null)).toEqual({ kind: 'none' });
    expect(drawn({ kind: 'stopped', press: 1 }, frame({ phase: 'degraded', stoppedAt: 'probes', notVerified: { why: 'nothing-fair' } }), 1, null).kind).toBe('not-restored');
    expect(drawn({ kind: 'waiting', press: 1, pressed: renewPressedOf(sessionGenerationOf(marked))!, door: 'live', walked: false, inFlight: false }, marked, 1, null))
      .toEqual({ kind: 'requested' });
  });

  it('gives a sentence of its own for every word the server sends, and one for a word or a mark it cannot read', () => {
    const said = (notVerified: unknown) => {
      const s = frame({ notVerified });
      return renewLine(null, drawn({ kind: 'renewed', press: 1, term: 1, n: 6 }, s, 0, null))?.text ?? '';
    };
    const known = NOT_VERIFIED_WORDS.map((why) => said({ why }));
    expect(new Set(known).size).toBe(NOT_VERIFIED_WORDS.length);
    for (const [i, text] of known.entries()) { expect(text).toMatch(/^Renewed, not verified · \S+ /); expect(text).not.toContain(NOT_VERIFIED_WORDS[i]); }
    expect(said({ why: 'no-live-check' })).toBe('Renewed, not verified · it has not passed a live check');
    const unknown = said({ why: 'later-word' });
    expect(unknown).toMatch(/^Renewed, not verified · /); expect(unknown).not.toContain('later-word'); expect(known).not.toContain(unknown);
    // A mark this build cannot read is still a mark: a generation without one reads as verified.
    for (const bad of [{}, { why: 7 }, true, 'nothing-fair']) expect(said(bad), JSON.stringify(bad)).toBe(unknown);
    expect(said(undefined)).toBe('Renewed');
  });

  it('its longer words are true for every reason, one where a check ran and could not be judged included', () => {
    for (const why of [...NOT_VERIFIED_WORDS, 'later-word']) {
      const title = renewLine(null, drawn({ kind: 'renewed', press: 1, term: 1, n: 6 }, frame({ notVerified: { why } }), 0, null))!.title;
      expect(title, why).toMatch(/no check has verified it: /); expect(title, why).not.toMatch(/nothing has checked/);
    }
  });
});
