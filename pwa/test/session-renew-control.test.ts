// Renew now for the Overlord (spec `docs/superpowers/specs/2026-12-21-overlord-renew-control-design.md`, plan
// `docs/superpowers/plans/2026-12-21-overlord-renew-control.md`, slice `renew-control`, Delivery step 3): strict expected
// failures, one per scenario of the acceptance table, each under its issued id. The offer follows the session's own
// generation (a live one, the Overlord's included, whatever the role, and nothing else); a waiting request is sent once per
// session and reads Requested; the row says when renewal waits and why; and it reads Renewed only when the generation has
// advanced with phase live and, for the Overlord, the rung is restored, else Not restored with the step that failed. Today's
// coordinator offer and its fault gate stay pinned by `session-renew-now.test.tsx`.
//
// The implementation PR removes only the `.fails` markers. Two additive, optional fields ride the live generation, each read
// by the field's one reader (`sessionGenerationOf`), with no change to the protocol number:
//   - `holdOff`, beside `due`: `{ until }`, the hold-off's end in wall-clock ms, sent while the hold-off stands (the frame
//     does not carry it today: measured for this PR). The fixture ends it an hour after the run's own clock, so the case
//     reads the same on any date.
//   - `stoppedAt`, beside `phase`: the step a degraded renewal stopped at, one word per edge into `degraded` in the server's
//     generation machine (`server/src/continuity/generationMachine.ts#generationStep`), drawn in fixed plain words. An absent
//     or unknown word reads "step not recorded", never the bare phase word.
// For the Overlord, restored means the ladder was read after the generation advanced, its effective rung equals the
// operator's chosen rung, and no binding cause holds it lower: a chat rung the operator chose counts as restored.
//
// Each case is whole in itself, as the review gate reads a new test file: its rows are revived from the wire's own reader,
// the page is the session screen's composition, the ladder is read through the store's own read, and every `api` call the
// case reaches is replaced by a `vi.fn` for the case and put back after it, so nothing renews. Fixture ids only.
import { createElement, Fragment } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ToastHost } from '@overlord/ui';
import { reviveFleetSession, type FleetSession } from '../../shared/api';
import { renewalTriggerWords } from '../../shared/continuity';
import type { LadderWire, Rung } from '../../shared/overlord-ladder';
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
  // @promise OVD-S98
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

  // @promise OVD-S99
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
      expect(screen.queryByRole('alert')).toBeNull();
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
    } finally {
      api.renewNow = real;
    }
  });

  // @promise OVD-S100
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
  });

  // @promise OVD-S101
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
      const rowWords = () => {
        const r = document.querySelector<HTMLButtonElement>('[data-section="overview"] button[data-command="session-renew"]');
        const described = (r?.getAttribute('aria-describedby') ?? '').split(' ').filter((x) => x !== '')
          .map((x) => document.getElementById(x)?.textContent ?? '');
        return [r?.textContent ?? '', ...described].join(' ');
      };
      const press = async () => {
        const r = document.querySelector<HTMLButtonElement>('[data-section="overview"] button[data-command="session-renew"]');
        if (r !== null) fireEvent.click(r);
        await act(async () => { await new Promise((x) => setTimeout(x, 0)); });
      };
      const ladder = (operatorRung: Rung, effectiveRung: Rung): LadderWire => ({ ok: true, operatorRung, operatorRungSource: 'set',
        effectiveRung, binding: [], latches: [], conditions: [], readBy: [], lastChange: null, rungs: [] });
      // The ladder as the store itself reads it: the word advertised, then one call of the ladder door.
      const readLadder = async (answer: LadderWire | Error) => {
        api.overlordLadder = vi.fn<typeof api.overlordLadder>(() => (answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)));
        await act(async () => { await useOverlordStore.getState().readAll(); });
      };
      api.renewNow = vi.fn<typeof api.renewNow>(() => Promise.resolve({ ok: true, id: 1, shadow: false }));
      api.serverCaps = vi.fn<typeof api.serverCaps>(() => Promise.resolve({ caps: ['overlord-v1'] }));
      api.overlordDesignation = vi.fn<typeof api.overlordDesignation>(() => Promise.reject(new Error('not read in this case')));
      api.overlordReadiness = vi.fn<typeof api.overlordReadiness>(() => Promise.reject(new Error('not read in this case')));

      // A coordinator: recorded is not restored, and neither is a walk in flight, on either number; the next generation,
      // live, is Renewed. Nothing reads Not restored before anything failed.
      const c = 'lane-a-project-a-c8';
      const one = render(page(row(c, 'coordinator', { n: 5 })));
      await press();
      for (const g of [{ n: 5 }, { n: 5, phase: 'renewing' }, { n: 6, phase: 'renewing' }]) {
        one.rerender(page(row(c, 'coordinator', g)));
        expect(rowWords(), JSON.stringify(g)).not.toMatch(/Renewed/);
        expect(rowWords(), JSON.stringify(g)).not.toMatch(/Not restored/);
      }
      one.rerender(page(row(c, 'coordinator', { n: 6 })));
      expect(rowWords()).toMatch(/Renewed/);
      expect(rowWords()).not.toMatch(/Not restored/);
      one.unmount();

      // A degraded renewal reported instead, on the old number or the new one: Not restored, naming the step it stopped at.
      // One word per edge into `degraded` in the generation machine, the number it stops on, and its fixed words.
      const steps: readonly (readonly [string, number, string])[] = [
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
      ];
      const d = 'lane-a-project-a-c9';
      expect(sessionGenerationOf(row(d, 'coordinator', { n: 6, phase: 'degraded', stoppedAt: 'checks-failed' })))
        .toMatchObject({ kind: 'live', n: 6, phase: 'degraded', stoppedAt: 'checks-failed' });
      const two = render(page(row(d, 'coordinator', { n: 5 })));
      await press();
      // A server that named no step reads that the step is not recorded, never the phase word alone.
      two.rerender(page(row(d, 'coordinator', { n: 5, phase: 'degraded' })));
      expect(rowWords()).toMatch(/Not restored/);
      expect(rowWords()).toMatch(/step not recorded/i);
      expect(rowWords()).not.toMatch(/Renewed/);
      for (const [stoppedAt, n, words] of steps) {
        two.rerender(page(row(d, 'coordinator', { n, phase: 'degraded', stoppedAt })));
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
      two.unmount();

      // The Overlord: the next generation is Renewed only once a ladder read after it answers its effective rung at the
      // operator's chosen rung. An unread or failed ladder is not a verified one, nor is a rung held below the chosen one.
      await readLadder(new Error('ladder unreachable'));
      const o = 'overlord-a1b2c3d4';
      const three = render(page(row(o, 'overlord', { n: 5 })));
      await press();
      three.rerender(page(row(o, 'overlord', { n: 6, phase: 'renewing' })));
      expect(rowWords()).not.toMatch(/Renewed/);
      expect(rowWords()).not.toMatch(/Not restored/);
      three.rerender(page(row(o, 'overlord', { n: 6 })));
      expect(rowWords()).not.toMatch(/Renewed/);
      await readLadder(new Error('ladder unreachable'));
      expect(rowWords()).not.toMatch(/Renewed/);
      await readLadder(ladder('full', 'off'));
      expect(rowWords()).toMatch(/Not restored/);
      expect(rowWords()).not.toMatch(/Renewed/);
      await readLadder(ladder('full', 'chat'));
      expect(rowWords()).toMatch(/Not restored/);
      expect(rowWords()).toMatch(/chat-only/i);
      expect(rowWords()).not.toMatch(/Renewed/);
      // A chat rung the operator chose is the rung restored.
      await readLadder(ladder('chat', 'chat'));
      expect(rowWords()).toMatch(/Renewed/);
      expect(rowWords()).not.toMatch(/Not restored/);
      await readLadder(ladder('full', 'full'));
      expect(rowWords()).toMatch(/Renewed/);
      expect(rowWords()).not.toMatch(/Not restored/);
      three.unmount();

      // A ladder answered before the generation advanced does not count: only a read after the advance verifies it.
      await readLadder(ladder('full', 'full'));
      const o2 = 'overlord-e5f6a7b8';
      const four = render(page(row(o2, 'overlord', { n: 5 })));
      await press();
      four.rerender(page(row(o2, 'overlord', { n: 6 })));
      expect(rowWords()).not.toMatch(/Renewed/);
      await readLadder(ladder('full', 'full'));
      expect(rowWords()).toMatch(/Renewed/);
    } finally {
      Object.assign(api, real);
      useOverlordStore.setState({ caps: { state: 'loading' }, designation: { state: 'loading' }, ladder: { state: 'loading' },
        readiness: { state: 'loading' }, ladderSeq: 0 });
    }
  });
});
