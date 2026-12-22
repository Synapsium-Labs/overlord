// Renew now for the Overlord (spec `docs/superpowers/specs/2026-12-21-overlord-renew-control-design.md`, plan
// `docs/superpowers/plans/2026-12-21-overlord-renew-control.md`, slice `renew-control`, Delivery step 3): strict expected
// failures, one per scenario of the acceptance table, each under its issued id. The offer follows the session's own
// generation (a live one, the Overlord's included, whatever the role, and nothing else); a waiting request is sent once per
// session and reads Requested; the row says when renewal waits and why; and it reads Renewed only when the generation has
// advanced with phase live and, for the Overlord, the rung is restored, else Not restored with the step that failed. Once
// the request is answered as shadow, refused, Renewed or Not restored, Renew now is offered again. The fault gate of Move is
// pinned here; `session-renew-now.test.tsx` pins today's coordinator-only offer, and the implementation PR rewrites it.
//
// The implementation PR removes only the `.fails` markers. Two additive, optional fields ride the live generation, each read
// by the field's one reader (`sessionGenerationOf`), with no change to the protocol number:
//   - `holdOff`, beside `due`: `{ until }`, the hold-off's end in wall-clock ms, sent while the hold-off stands (the frame
//     does not carry it today: measured for this PR). The fixture ends it an hour after the run's own clock, so the case
//     reads the same on any date.
//   - `stoppedAt`, beside `phase`: the step a degraded renewal stopped at, one word per edge into `degraded` in the server's
//     generation machine (`server/src/continuity/generationMachine.ts#generationStep`), drawn in fixed plain words. An absent
//     or unknown word reads "step not recorded", never the bare phase word.
// For the Overlord, restored means the ladder was read after the generation was seen advanced with phase live, its effective
// rung equals the operator's chosen rung, and no binding cause stands: a chat rung the operator chose counts as restored. A
// press on a generation that already reads degraded reads Requested until a walk of this request is seen (a phase that is
// not degraded, another number or another step); only then does degraded read Not restored. The ladder fixtures carry the
// binding the server's decider would send with them (`server/src/coord/overlordLadder.ts#effectiveRung`).
//
// Each case is whole in itself, as the review gate reads a new test file: its rows are revived from the wire's own reader,
// the page is the session screen's composition, and the ladder is read through the store's own read. The renew door and the
// Overlord's reads are replaced by a `vi.fn` for the case and put back after it; the page's own lists still make three real
// reads (products, programmes and the portfolio), none of which renews anything. Fixture ids only.
import { createElement, Fragment } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ToastHost } from '@overlord/ui';
import { reviveFleetSession, type FleetSession } from '../../shared/api';
import { renewalTriggerWords } from '../../shared/continuity';
import type { Binding, LadderWire, Rung } from '../../shared/overlord-ladder';
import { sessionGenerationOf } from '../../shared/sessionGeneration';
import { api } from '../src/lib/api';
import { ApiError } from '../src/lib/apiError';
import { CommandLayer } from '../src/command/CommandLayer';
import { SessionFlows } from '../src/session/SessionFlows';
import { SessionHeader, useSessionHeaderView, type SessionHeaderProps } from '../src/session/SessionHeader';
import { OverviewSections } from '../src/inspector/OverviewSections';
import { useOverlordStore } from '../src/stores/overlord';
import { sessionMenu } from '../src/session/sessionMenu';
import { generationLineOf } from '../src/session/generationWords';

describe('Renew now for the Overlord (strict expected failures until the implementation PR)', () => {
  // @promise OVD-S112
  it.fails('offers Renew now where the generation reads live, the Overlord included, with the fault gate of Move; never elsewhere', () => {
    const row = (id: string, role: string | null, generation: unknown, over: Record<string, unknown> = {}): FleetSession =>
      reviveFleetSession({ id, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w', status: 'idle',
        dialogPending: false, ultracode: false, role, ...(generation === undefined ? {} : { generation }), ...over })!;
    const fault = { substrate: { at: 1, text: 'tmux socket gone' } };
    const faultTitle = 'tmux unreachable — tmux socket gone';
    const body = row('overlord-a1b2c3d4', 'overlord', { kind: 'live', term: 1, n: 5, due: { kind: 'none' } });
    expect(sessionMenu(body).find((e) => e.id === 'session-renew')).toMatchObject({ label: 'Renew now', enabled: true });
    const faulted = sessionMenu(row('overlord-a1b2c3d4', 'overlord', { kind: 'live', term: 1, n: 5 }, fault));
    expect(faulted.find((e) => e.id === 'session-renew')).toMatchObject({ enabled: false, title: faultTitle });
    expect(faulted.find((e) => e.id === 'session-swap')).toMatchObject({ enabled: false, title: faultTitle });
    // The generation decides, not a role list: a live row of any other role, or of none, is offered it too.
    for (const role of ['child', null]) {
      expect(sessionMenu(row(`lane-a-project-a-${String(role)}`, role, { kind: 'live', term: 1, n: 2 }))
        .find((e) => e.id === 'session-renew'), `live ${String(role)}`).toMatchObject({ label: 'Renew now', enabled: true });
    }
    // No live generation, whatever the role: none, unmeasured, and a server that did not say (unknown).
    for (const g of [{ kind: 'none' }, { kind: 'unmeasured', what: 'the generations' }, undefined]) {
      for (const role of ['coordinator', 'overlord']) {
        expect(sessionMenu(row(`lane-a-project-a-${role}`, role, g)).map((e) => e.id), `${role} ${JSON.stringify(g)}`)
          .not.toContain('session-renew');
      }
    }
    // The card and the palette draw what the entry offers.
    const header: SessionHeaderProps = { session: body, status: 'idle', statusUpdatedAt: null, onInterrupt: vi.fn(), onBack: vi.fn() };
    const Card = (p: SessionHeaderProps) => createElement(OverviewSections, { view: useSessionHeaderView(p) });
    const actions = { changeModel: vi.fn(), changeEffort: vi.fn(), openHistory: vi.fn(), moveAccount: vi.fn(), archive: vi.fn(),
      restore: vi.fn(), openTerminal: vi.fn(), reapWorkspace: vi.fn() };
    render(createElement(Fragment, null, createElement(CommandLayer, { openNewSession: vi.fn() }),
      createElement(SessionFlows, { session: body, actions }, createElement(SessionHeader, header), createElement(Card, header))));
    expect(document.querySelector('[data-section="overview"] button[data-command="session-renew"]')).not.toBeNull();
    fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
    expect(screen.queryByRole('option', { name: /Renew now/ })).not.toBeNull();
  });

  // @promise OVD-S113
  it.fails('sends one request per session while one waits, and a renew-pending answer reads Requested, never an error', async () => {
    const real = api.renewNow;
    try {
      const row = (id: string): FleetSession => reviveFleetSession({ id, wrapper: 'lane-a', home: 'lane-a', project: 'project-a',
        workdir: '/w', status: 'idle', dialogPending: false, ultracode: false, role: 'coordinator',
        generation: { kind: 'live', term: 1, n: 5, due: { kind: 'none' } } })!;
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
      const pressFromPalette = async () => {
        fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
        const option = screen.queryByRole('option', { name: /Renew now/ });
        if (option !== null) fireEvent.click(option);
        await settle();
      };

      const c4 = 'lane-a-project-a-c4';
      const c5 = 'lane-a-project-a-c5';
      let answer: (v: { ok: true; id: number; shadow: boolean }) => void = () => {};
      const first = vi.fn<typeof api.renewNow>(() => new Promise((r) => { answer = r; }));
      api.renewNow = first;
      const view = render(page(row(c4)));
      await press();
      await press(); // again while the first is in flight
      expect(first).toHaveBeenCalledTimes(1);
      expect(first).toHaveBeenCalledWith(c4);
      await act(async () => { answer({ ok: true, id: 1, shadow: false }); });
      await settle();
      expect(rowWords()).toMatch(/Requested/);
      expect(renewRow()).toBeDisabled();
      await press(); // and again once it is recorded, from the row and from the palette
      await pressFromPalette();
      expect(first).toHaveBeenCalledTimes(1);

      // Another session on the same page: the first one's waiting request is not its own, so its press is sent, once. The
      // server already holds a request of this session's: its renew-pending reads Requested, not a failure, and sends no more.
      const second = vi.fn<typeof api.renewNow>(() => Promise.reject(new ApiError(409, { ok: false, error: 'renew-pending' })));
      api.renewNow = second;
      view.rerender(page(row(c5)));
      expect(rowWords()).not.toMatch(/Requested/);
      expect(renewRow()).not.toBeDisabled();
      await press();
      expect(second).toHaveBeenCalledTimes(1);
      expect(second).toHaveBeenCalledWith(c5);
      // Asked of the page itself: an open palette hides the toast host from the accessibility tree, so a role query would
      // find no toast even where one is drawn.
      expect(document.querySelector('[role="alert"]')).toBeNull();
      expect(rowWords()).toMatch(/Requested/);
      expect(renewRow()).toBeDisabled();
      await press();
      await pressFromPalette();
      expect(second).toHaveBeenCalledTimes(1);

      // Back to the first session: its request still waits, and nothing more is sent for either.
      view.rerender(page(row(c4)));
      expect(rowWords()).toMatch(/Requested/);
      await press();
      expect(first).toHaveBeenCalledTimes(1);
      expect(second).toHaveBeenCalledTimes(1);
      // A switch of session unmounts the screen (the app keys it by session): the request outlives it, so the first session,
      // drawn again, still reads Requested and sends nothing more.
      view.unmount();
      const again = render(page(row(c4)));
      expect(rowWords()).toMatch(/Requested/);
      expect(renewRow()).toBeDisabled();
      await press();
      await pressFromPalette();
      expect(first).toHaveBeenCalledTimes(1);
      again.unmount();

      // A press that ends at once gives Renew now back: answered as shadow (recorded, renews nothing) or refused for another
      // reason, it never reads Requested and a second press is sent.
      const shadow = vi.fn<typeof api.renewNow>(() => Promise.resolve({ ok: true, id: 2, shadow: true }));
      const refused = vi.fn<typeof api.renewNow>(() => Promise.reject(new ApiError(409, { ok: false, error: 'renew-not-long-lived' })));
      for (const [id, call] of [['lane-a-project-a-c10', shadow], ['lane-a-project-a-c11', refused]] as const) {
        api.renewNow = call;
        const done = render(page(row(id)));
        await press();
        expect(call, id).toHaveBeenCalledTimes(1);
        expect(rowWords(), id).not.toMatch(/Requested/);
        expect(renewRow(), id).not.toBeDisabled();
        await press();
        expect(call, id).toHaveBeenCalledTimes(2);
        done.unmount();
      }
    } finally {
      api.renewNow = real;
    }
  });

  // @promise OVD-S114
  it.fails('says that renewal waits and why, for a hold-off after a degraded renewal or a due not started, never that one is under way', () => {
    const row = (id: string, role: string, generation: Record<string, unknown>): FleetSession =>
      reviveFleetSession({ id, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w', status: 'idle',
        dialogPending: false, ultracode: false, role, generation: { kind: 'live', term: 1, n: 5, due: { kind: 'none' }, ...generation } })!;
    const underWay = /renewing|in flight|under way/i;
    // An hour after this run's own clock: a hold-off that stands whenever the case runs.
    const holdOff = { until: Date.now() + 60 * 60_000 };
    const due = generationLineOf(row('lane-a-project-a-c6', 'coordinator', { due: { kind: 'due', why: 'hard-cap', cls: 'hard' } }));
    expect(due?.text).toMatch(/wait/i);
    expect(due?.spoken).toContain(renewalTriggerWords('hard-cap'));
    expect(due?.spoken).not.toMatch(underWay);
    const heldRow = row('lane-a-project-a-c7', 'coordinator', { holdOff });
    expect(sessionGenerationOf(heldRow)).toMatchObject({ kind: 'live', holdOff });
    const held = generationLineOf(heldRow);
    expect(held?.text).toMatch(/wait/i);
    expect(held?.spoken).toMatch(/hold-off|held off/i);
    expect(held?.spoken).not.toMatch(underWay);
    // The Overlord's row says the same.
    expect(generationLineOf(row('overlord-a1b2c3d4', 'overlord', { holdOff }))?.text).toMatch(/wait/i);
    // So does a degraded row the server holds off: every step into degraded sets the hold-off, and its words still say so.
    const stopped = generationLineOf(row('lane-a-project-a-c7', 'coordinator', { phase: 'degraded', stoppedAt: 'checks-failed', holdOff }));
    expect(stopped?.text).toMatch(/wait/i);
    expect(stopped?.spoken).toMatch(/hold-off|held off/i);
    expect(stopped?.spoken).not.toMatch(underWay);
  });

  // @promise OVD-S115
  it.fails('reads Renewed only when the generation advanced with phase live and the Overlord rung is restored, else Not restored with the step', async () => {
    const real = { renewNow: api.renewNow, serverCaps: api.serverCaps, overlordLadder: api.overlordLadder,
      overlordDesignation: api.overlordDesignation, overlordReadiness: api.overlordReadiness };
    try {
      const row = (id: string, role: string, generation: Record<string, unknown>): FleetSession =>
        reviveFleetSession({ id, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w', status: 'idle',
          dialogPending: false, ultracode: false, role, generation: { kind: 'live', term: 1, due: { kind: 'none' }, ...generation } })!;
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
      const press = async () => {
        const r = renewRow();
        if (r !== null) fireEvent.click(r);
        await act(async () => { await new Promise((x) => setTimeout(x, 0)); });
      };
      const pressFromPalette = async () => {
        fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
        const option = screen.queryByRole('option', { name: /Renew now/ });
        if (option !== null) fireEvent.click(option);
        await act(async () => { await new Promise((x) => setTimeout(x, 0)); });
      };
      // A press after an outcome is really sent, and its request is tracked: it reads Requested and cannot be sent again.
      const pressAgain = async () => {
        const before = door.mock.calls.length;
        await press();
        expect(door).toHaveBeenCalledTimes(before + 1);
        expect(rowWords()).toMatch(/Requested/);
        expect(renewRow()).toBeDisabled();
      };
      // The request the server still holds, carried on the old number as an operator due
      // (`server/src/continuity/renewNow.ts#renewNowStands`).
      const standing = { kind: 'due', why: 'operator', cls: 'soft' };
      // One standing cause and its cap, as the decider binds it; a latch rides the wire's latches too, a condition its conditions.
      const cause = (name: string, kind: 'latch' | 'condition', cap: Rung, known = true): Binding =>
        ({ cause: name, kind, cap, reading: 'standing', known });
      const ladder = (operatorRung: Rung, effectiveRung: Rung, binding: ReadonlyArray<Binding> = []): LadderWire => ({ ok: true,
        operatorRung, operatorRungSource: 'set', effectiveRung, binding,
        latches: binding.filter((b) => b.kind === 'latch')
          .map((b) => ({ cause: b.cause, cap: b.cap, raisedAt: 1, detail: '', known: b.known, narrowing: { state: 'done' } })),
        conditions: binding.filter((b) => b.kind === 'condition')
          .map((b) => ({ cause: b.cause, reading: 'standing', effect: { kind: 'cap', cap: b.cap } })),
        readBy: [], lastChange: null, rungs: [] });
      // The ladder as the store itself reads it: the word advertised, then one call of the ladder door.
      const readLadder = async (answer: LadderWire | Error) => {
        api.overlordLadder = vi.fn<typeof api.overlordLadder>(() => (answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)));
        await act(async () => { await useOverlordStore.getState().readAll(); });
      };
      // The ladder door down from here on: a page that reads the ladder itself on seeing the advance reads no answer.
      const ladderDown = () => {
        api.overlordLadder = vi.fn<typeof api.overlordLadder>(() => Promise.reject(new Error('ladder unreachable')));
      };
      const door = vi.fn<typeof api.renewNow>(() => Promise.resolve({ ok: true, id: 1, shadow: false }));
      api.renewNow = door;
      api.serverCaps = vi.fn<typeof api.serverCaps>(() => Promise.resolve({ caps: ['overlord-v1'] }));
      api.overlordDesignation = vi.fn<typeof api.overlordDesignation>(() => Promise.reject(new Error('not read in this case')));
      api.overlordReadiness = vi.fn<typeof api.overlordReadiness>(() => Promise.reject(new Error('not read in this case')));

      // A coordinator: recorded is not restored, and neither is a walk in flight, on either number; the next generation,
      // live, is Renewed. Nothing reads Not restored before anything failed.
      const c = 'lane-a-project-a-c8';
      const one = render(page(row(c, 'coordinator', { n: 5 })));
      await press();
      // A walk that went back to live on the old number did not renew it.
      one.rerender(page(row(c, 'coordinator', { n: 5, phase: 'renewing' })));
      one.rerender(page(row(c, 'coordinator', { n: 5, due: standing })));
      expect(rowWords()).not.toMatch(/Renewed/);
      for (const g of [{ n: 5, due: standing }, { n: 5, phase: 'renewing', due: standing }, { n: 6, phase: 'renewing' }]) {
        one.rerender(page(row(c, 'coordinator', g)));
        expect(rowWords(), JSON.stringify(g)).not.toMatch(/Renewed/);
        expect(rowWords(), JSON.stringify(g)).not.toMatch(/Not restored/);
        // The request still waits on every frame of the walk: no second one can be sent.
        expect(renewRow(), JSON.stringify(g)).toBeDisabled();
      }
      // Nor from the palette.
      await pressFromPalette();
      expect(api.renewNow).toHaveBeenCalledTimes(1);
      one.rerender(page(row(c, 'coordinator', { n: 6 })));
      expect(rowWords()).toMatch(/Renewed/);
      expect(rowWords()).not.toMatch(/Not restored/);
      // Renewed ends the request: Renew now is offered again, and a press sends a new request, which waits.
      expect(renewRow()).not.toBeDisabled();
      await press();
      expect(api.renewNow).toHaveBeenCalledTimes(2);
      expect(rowWords()).toMatch(/Requested/);
      expect(renewRow()).toBeDisabled();
      one.unmount();

      // A degraded renewal reported instead, on the old number or the new one: Not restored, naming the step it stopped at.
      // One word per edge into `degraded` in the generation machine, the number it stops on, and its fixed words.
      const steps = [
        ['drain-timed-out', 5, 'its work did not settle in time'],               // draining, deadline (unproven)
        ['switched-off', 5, 'renewal was switched off'],                         // any walk, disarmed
        ['end-failed', 5, 'ending the old conversation failed'],                 // clearing, host-failed before the first half
        ['end-timed-out', 5, 'ending the old conversation timed out'],           // clearing, deadline before the first half
        ['start-failed', 5, 'the new conversation could not be started'],        // clearing, host-gave-up
        ['start-timed-out', 5, 'the new conversation did not start in time'],    // clearing, deadline after the first half
        ['refused', 5, 'the renewal was refused before it ran'],                 // clearing, refused-before-call (lasting)
        ['card-not-read', 6, 'the new conversation did not read its card'],      // carded, deadline
        ['checks-failed', 6, 'the start checks failed'],                         // probing, a second failed round
        ['checks-timed-out', 6, 'the start checks did not finish in time'],      // probing, deadline
      ] as const;
      const d = 'lane-a-project-a-c9';
      expect(sessionGenerationOf(row(d, 'coordinator', { n: 6, phase: 'degraded', stoppedAt: 'checks-failed' })))
        .toMatchObject({ kind: 'live', n: 6, phase: 'degraded', stoppedAt: 'checks-failed' });
      const two = render(page(row(d, 'coordinator', { n: 5 })));
      await press();
      // A server that named no step reads that the step is not recorded, never the phase word alone. A failure on the pressed
      // number still carries the standing operator due, as the server sends it: the phase decides, and the request has ended.
      two.rerender(page(row(d, 'coordinator', { n: 5, phase: 'degraded', due: standing })));
      expect(rowWords()).toMatch(/Not restored/);
      expect(rowWords()).toMatch(/step not recorded/i);
      expect(rowWords()).not.toMatch(/Renewed/);
      expect(renewRow()).not.toBeDisabled();
      for (const [stoppedAt, n, words] of steps) {
        two.rerender(page(row(d, 'coordinator', { n, phase: 'degraded', stoppedAt, ...(n === 5 ? { due: standing } : {}) })));
        expect(rowWords(), stoppedAt).toMatch(/Not restored/);
        expect(rowWords(), stoppedAt).toMatch(new RegExp(words, 'i'));
        expect(rowWords(), stoppedAt).not.toMatch(/step not recorded/i);
        expect(rowWords(), stoppedAt).not.toMatch(/Renewed/);
      }
      // So does one on the new number, and a word this build does not know.
      for (const g of [{ n: 6, phase: 'degraded' }, { n: 6, phase: 'degraded', stoppedAt: 'a-later-step' }]) {
        two.rerender(page(row(d, 'coordinator', g)));
        expect(rowWords(), JSON.stringify(g)).toMatch(/Not restored/);
        expect(rowWords(), JSON.stringify(g)).toMatch(/step not recorded/i);
        expect(rowWords(), JSON.stringify(g)).not.toMatch(/Renewed/);
      }
      // Not restored ends the request too, so the operator can try again.
      expect(renewRow()).not.toBeDisabled();
      // Held off after the step, it says both: the step it stopped at, and that renewal waits.
      two.rerender(page(row(d, 'coordinator', { n: 6, phase: 'degraded', stoppedAt: 'checks-failed', holdOff: { until: Date.now() + 60 * 60_000 } })));
      expect(rowWords()).toMatch(/Not restored/);
      expect(rowWords()).toMatch(/the start checks failed/i);
      expect(rowWords()).toMatch(/hold-off|held off/i);
      // And the try is really sent, and waits.
      await press();
      expect(api.renewNow).toHaveBeenCalledTimes(4);
      expect(rowWords()).toMatch(/Requested/);
      expect(renewRow()).toBeDisabled();
      two.unmount();

      // A press on a generation that already reads degraded: that failure is not this request's outcome. It reads Requested,
      // through the same frame drawn again, until a walk of this request is seen; only then does degraded read Not restored.
      const e = 'lane-a-project-a-c12';
      const failed = { n: 6, phase: 'degraded', stoppedAt: 'end-failed' };
      const redo = render(page(row(e, 'coordinator', failed)));
      expect(rowWords()).not.toMatch(/Not restored|Requested/);
      await press();
      expect(rowWords()).toMatch(/Requested/);
      expect(rowWords()).not.toMatch(/Not restored/);
      redo.rerender(page(row(e, 'coordinator', { ...failed })));
      expect(rowWords()).toMatch(/Requested/);
      expect(rowWords()).not.toMatch(/Not restored/);
      expect(renewRow()).toBeDisabled();
      redo.rerender(page(row(e, 'coordinator', { n: 6, phase: 'renewing' })));
      expect(rowWords()).not.toMatch(/Not restored/);
      redo.rerender(page(row(e, 'coordinator', failed)));
      expect(rowWords()).toMatch(/Not restored/);
      expect(rowWords()).toMatch(/ending the old conversation failed/i);
      redo.unmount();
      // Another number, or another step, is a walk seen as well.
      const walks = [
        ['lane-a-project-a-c13', { n: 7, phase: 'degraded', stoppedAt: 'end-failed' }, 'ending the old conversation failed'],
        ['lane-a-project-a-c14', { n: 6, phase: 'degraded', stoppedAt: 'start-failed' }, 'the new conversation could not be started'],
      ] as const;
      for (const [id, walked, words] of walks) {
        const view = render(page(row(id, 'coordinator', failed)));
        await press();
        expect(rowWords(), id).toMatch(/Requested/);
        view.rerender(page(row(id, 'coordinator', walked)));
        expect(rowWords(), id).toMatch(/Not restored/);
        expect(rowWords(), id).toMatch(new RegExp(words, 'i'));
        view.unmount();
      }

      // The Overlord: the next generation is Renewed only once a ladder read after it answers its effective rung at the
      // operator's chosen rung. An unread or failed ladder is not a verified one, nor is a rung held below the chosen one.
      await readLadder(new Error('ladder unreachable'));
      const o = 'overlord-a1b2c3d4';
      const three = render(page(row(o, 'overlord', { n: 5 })));
      await press();
      // A walk that went back to live on the old number did not renew it either, even with the ladder read back at its rung.
      three.rerender(page(row(o, 'overlord', { n: 5, phase: 'renewing' })));
      expect(renewRow()).toBeDisabled();
      three.rerender(page(row(o, 'overlord', { n: 5, due: standing })));
      await readLadder(ladder('full', 'full'));
      expect(rowWords()).not.toMatch(/Renewed/);
      expect(renewRow()).toBeDisabled();
      // While the new generation still reads renewing, even a ladder read back at the chosen rung verifies nothing.
      three.rerender(page(row(o, 'overlord', { n: 6, phase: 'renewing' })));
      await readLadder(ladder('full', 'full'));
      expect(rowWords()).not.toMatch(/Renewed/);
      expect(rowWords()).not.toMatch(/Not restored/);
      expect(renewRow()).toBeDisabled();
      // Seen live, it waits for a read after that: the read during the walk is not one, nor is a failed read's kept value.
      // The page may read the ladder itself on seeing the advance; here that read finds the door down.
      ladderDown();
      three.rerender(page(row(o, 'overlord', { n: 6 })));
      expect(rowWords()).not.toMatch(/Renewed/);
      // Waiting for the verifying read is not a failure either, and the request still waits: no second one can be sent.
      expect(rowWords()).not.toMatch(/Not restored/);
      expect(renewRow()).toBeDisabled();
      await readLadder(new Error('ladder unreachable'));
      expect(rowWords()).not.toMatch(/Renewed/);
      expect(rowWords()).not.toMatch(/Not restored/);
      expect(renewRow()).toBeDisabled();
      // A rung held below the chosen one is not restored, nor is the chosen rung while a cause binds it: each fixture carries
      // the binding the server sends with it (a latch this build does not know keeps the cap it was raised with).
      await readLadder(ladder('full', 'off', [cause('a-later-latch', 'latch', 'off', false)]));
      expect(rowWords()).toMatch(/Not restored/);
      expect(rowWords()).not.toMatch(/Renewed/);
      // Not restored ends the request: Renew now is offered again.
      expect(renewRow()).not.toBeDisabled();
      await readLadder(ladder('full', 'chat', [cause('generation-degraded', 'condition', 'chat')]));
      expect(rowWords()).toMatch(/Not restored/);
      expect(rowWords()).toMatch(/chat-only/i);
      expect(rowWords()).not.toMatch(/Renewed/);
      await readLadder(ladder('full', 'advise', [cause('shared-user', 'condition', 'advise')]));
      expect(rowWords()).toMatch(/Not restored/);
      expect(rowWords()).not.toMatch(/Renewed/);
      await readLadder(ladder('chat', 'chat', [cause('probes-failed-twice', 'latch', 'chat')]));
      expect(rowWords()).toMatch(/Not restored/);
      expect(rowWords()).not.toMatch(/Renewed/);
      await readLadder(ladder('chat', 'chat', [cause('load-past-95', 'condition', 'chat')]));
      expect(rowWords()).toMatch(/Not restored/);
      expect(rowWords()).not.toMatch(/Renewed/);
      // A latch this build does not know binds the rung too, even where it caps no lower than the chosen one.
      await readLadder(ladder('chat', 'chat', [cause('a-later-latch', 'latch', 'chat', false)]));
      expect(rowWords()).toMatch(/Not restored/);
      expect(rowWords()).not.toMatch(/Renewed/);
      // A chat rung the operator chose, with nothing binding it, is the rung restored.
      await readLadder(ladder('chat', 'chat'));
      expect(rowWords()).toMatch(/Renewed/);
      expect(rowWords()).not.toMatch(/Not restored/);
      await readLadder(ladder('full', 'full'));
      expect(rowWords()).toMatch(/Renewed/);
      expect(rowWords()).not.toMatch(/Not restored/);
      expect(renewRow()).not.toBeDisabled();
      await pressAgain();
      three.unmount();
      // After the Overlord is left held below its chosen rung, a press is sent again, and that request waits too.
      const o5 = 'overlord-f1e2d3c4';
      const seven = render(page(row(o5, 'overlord', { n: 5 })));
      await press();
      seven.rerender(page(row(o5, 'overlord', { n: 6 })));
      await readLadder(ladder('full', 'chat', [cause('generation-degraded', 'condition', 'chat')]));
      expect(rowWords()).toMatch(/Not restored/);
      await pressAgain();
      seven.unmount();

      // A ladder answered before the generation was seen advanced does not count, whether before the press or after it, and
      // whether it shows the rung restored or held, nor does the value a failed read keeps after the advance: only an answer to
      // a read after the advance verifies it.
      await readLadder(ladder('full', 'full'));
      const o2 = 'overlord-e5f6a7b8';
      const four = render(page(row(o2, 'overlord', { n: 5 })));
      await press();
      await readLadder(ladder('full', 'full'));
      await readLadder(ladder('full', 'chat', [cause('generation-degraded', 'condition', 'chat')]));
      ladderDown();
      four.rerender(page(row(o2, 'overlord', { n: 6 })));
      expect(rowWords()).not.toMatch(/Renewed/);
      expect(rowWords()).not.toMatch(/Not restored/);
      expect(renewRow()).toBeDisabled();
      await readLadder(new Error('ladder unreachable'));
      expect(rowWords()).not.toMatch(/Renewed/);
      expect(rowWords()).not.toMatch(/Not restored/);
      await readLadder(ladder('full', 'full'));
      expect(rowWords()).toMatch(/Renewed/);
      four.unmount();
      // Nor does a read issued before the advance and answered after it.
      const o4 = 'overlord-a3b4c5d6';
      const six = render(page(row(o4, 'overlord', { n: 5 })));
      await press();
      // Every call is held, so a read the page makes itself on the advance waits too; the one issued before it is answered.
      const releases: Array<(w: LadderWire) => void> = [];
      api.overlordLadder = vi.fn<typeof api.overlordLadder>(() => new Promise<LadderWire>((x) => { releases.push(x); }));
      const held = useOverlordStore.getState().readAll();
      await act(async () => { await new Promise((x) => setTimeout(x, 0)); });
      expect(api.overlordLadder).toHaveBeenCalledTimes(1);
      six.rerender(page(row(o4, 'overlord', { n: 6 })));
      await act(async () => { releases[0]?.(ladder('full', 'full')); await held; });
      expect(rowWords()).not.toMatch(/Renewed/);
      expect(rowWords()).not.toMatch(/Not restored/);
      await readLadder(ladder('full', 'full'));
      expect(rowWords()).toMatch(/Renewed/);
      six.unmount();

      // A degraded Overlord is Not restored with its step, even with the ladder read back at the chosen rung.
      const o3 = 'overlord-c9d0e1f2';
      const five = render(page(row(o3, 'overlord', { n: 5 })));
      await press();
      five.rerender(page(row(o3, 'overlord', { n: 6, phase: 'renewing' })));
      await readLadder(ladder('full', 'full'));
      five.rerender(page(row(o3, 'overlord', { n: 6, phase: 'degraded', stoppedAt: 'checks-failed' })));
      await readLadder(ladder('full', 'full'));
      expect(rowWords()).toMatch(/Not restored/);
      expect(rowWords()).toMatch(/the start checks failed/i);
      expect(rowWords()).not.toMatch(/Renewed/);
      // Not restored ends the Overlord's request too: Renew now is offered again, a press is sent and waits, and the failure
      // it was pressed on is not the new request's outcome.
      expect(renewRow()).not.toBeDisabled();
      await pressAgain();
      expect(rowWords()).not.toMatch(/Not restored/);
      five.unmount();
    } finally {
      Object.assign(api, real);
      useOverlordStore.setState({ caps: { state: 'loading' }, designation: { state: 'loading' }, ladder: { state: 'loading' },
        readiness: { state: 'loading' }, ladderSeq: 0 });
    }
  });
});
