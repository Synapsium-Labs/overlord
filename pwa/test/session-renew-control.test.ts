// Renew now for the Overlord (spec `docs/superpowers/specs/2026-12-21-overlord-renew-control-design.md`, plan
// `docs/superpowers/plans/2026-12-21-overlord-renew-control.md`, slice `renew-control`, Delivery step 3): strict expected
// failures, one per scenario of the acceptance table, each under its issued id. The offer follows the session's own
// generation (a live one, the Overlord's included, and nothing else); a waiting request is sent once and reads Requested;
// the row says when renewal waits and why; and it reads Renewed only when the generation has advanced with phase live and,
// for the Overlord, the rung has left chat-only, else Not restored. Today's coordinator offer and its fault gate stay pinned
// by `session-renew-now.test.tsx`.
//
// The implementation PR removes only the `.fails` markers. The hold-off rides the generation as an additive, optional field
// beside `due` (`holdOff`, its end in wall-clock ms), read by the field's one reader: the frame does not carry it today
// (measured for this PR). Each case is whole in itself, as the review gate reads a new test file: its rows are revived
// from the wire's own reader, the page is the session screen's composition, and `api.renewNow` is replaced by a `vi.fn`
// for the case and put back after it, so nothing renews. Fixture ids only.
import { createElement, Fragment } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ToastHost } from '@overlord/ui';
import { reviveFleetSession, type FleetSession } from '../../shared/api';
import { renewalTriggerWords } from '../../shared/continuity';
import type { LadderWire } from '../../shared/overlord-ladder';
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
  it.fails('sends one request while one waits, and a renew-pending answer reads Requested, never an error', async () => {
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

      let answer: (v: { ok: true; id: number; shadow: boolean }) => void = () => {};
      const first = vi.fn<typeof api.renewNow>(() => new Promise((r) => { answer = r; }));
      api.renewNow = first;
      const view = render(page(row('lane-a-project-a-c4')));
      await press();
      await press(); // again while the first is in flight
      expect(first).toHaveBeenCalledTimes(1);
      await act(async () => { answer({ ok: true, id: 1, shadow: false }); });
      await settle();
      expect(rowWords()).toMatch(/Requested/);
      expect(renewRow()).toBeDisabled();
      await press(); // and again once it is recorded, from the row and from the palette
      await pressFromPalette();
      expect(first).toHaveBeenCalledTimes(1);
      view.unmount();

      // The server already holds a request of this session's: its renew-pending reads the same, not as a failure.
      api.renewNow = vi.fn<typeof api.renewNow>(() => Promise.reject(new ApiError(409, { ok: false, error: 'renew-pending' })));
      render(page(row('lane-a-project-a-c5')));
      await press();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(rowWords()).toMatch(/Requested/);
      expect(renewRow()).toBeDisabled();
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
    const holdOff = { until: 1_800_000_060_000 };
    const due = generationLineOf(row('lane-a-project-a-c6', 'coordinator', { due: { kind: 'due', why: 'hard-cap', cls: 'hard' } }));
    expect(due?.text).toMatch(/wait/i);
    expect(due?.spoken).toContain(renewalTriggerWords('hard-cap'));
    expect(due?.spoken).not.toMatch(underWay);
    const held = generationLineOf(row('lane-a-project-a-c7', 'coordinator', { holdOff }));
    expect(held?.text).toMatch(/wait/i);
    expect(held?.spoken).toMatch(/hold-off|held off/i);
    expect(held?.spoken).not.toMatch(underWay);
    // The Overlord's row says the same.
    expect(generationLineOf(row('overlord-a1b2c3d4', 'overlord', { holdOff }))?.text).toMatch(/wait/i);
  });

  // @promise OVD-S101
  it.fails('reads Renewed only when the generation advanced with phase live and the Overlord left chat-only, else Not restored', async () => {
    const real = api.renewNow;
    const realLadder = api.overlordLadder;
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
      const ladder = (effectiveRung: 'chat' | 'full'): LadderWire => ({ ok: true, operatorRung: 'full', operatorRungSource: 'set',
        effectiveRung, binding: [], latches: [], conditions: [], readBy: [], lastChange: null, rungs: [] });
      const holdLadder = (effectiveRung: 'chat' | 'full') => {
        api.overlordLadder = vi.fn<typeof api.overlordLadder>(() => Promise.resolve(ladder(effectiveRung)));
        act(() => { useOverlordStore.setState({ ladder: { state: 'answered', value: ladder(effectiveRung), at: 1_800_000_000_000 } }); });
      };
      api.renewNow = vi.fn<typeof api.renewNow>(() => Promise.resolve({ ok: true, id: 1, shadow: false }));

      // A coordinator: recorded is not restored; a walk in flight is not restored; the next generation, live, is Renewed.
      const c = 'lane-a-project-a-c8';
      const one = render(page(row(c, 'coordinator', { n: 5 })));
      await press();
      expect(rowWords()).not.toMatch(/Renewed/);
      one.rerender(page(row(c, 'coordinator', { n: 5, phase: 'renewing' })));
      expect(rowWords()).not.toMatch(/Renewed/);
      one.rerender(page(row(c, 'coordinator', { n: 6 })));
      expect(rowWords()).toMatch(/Renewed/);
      one.unmount();

      // A degraded renewal reported instead: Not restored, naming the step that failed.
      const d = 'lane-a-project-a-c9';
      const two = render(page(row(d, 'coordinator', { n: 5 })));
      await press();
      two.rerender(page(row(d, 'coordinator', { n: 5, phase: 'degraded' })));
      expect(rowWords()).toMatch(/Not restored/);
      expect(rowWords()).toMatch(/renewal stopped/i);
      expect(rowWords()).not.toMatch(/Renewed/);
      two.unmount();

      // The Overlord: the next generation while the rung is still chat-only is Not restored; once it leaves chat-only, Renewed.
      holdLadder('chat');
      const o = 'overlord-a1b2c3d4';
      const three = render(page(row(o, 'overlord', { n: 5 })));
      await press();
      three.rerender(page(row(o, 'overlord', { n: 6 })));
      expect(rowWords()).toMatch(/Not restored/);
      expect(rowWords()).toMatch(/chat-only/i);
      holdLadder('full');
      three.rerender(page(row(o, 'overlord', { n: 6 })));
      expect(rowWords()).toMatch(/Renewed/);
      expect(rowWords()).not.toMatch(/Not restored/);
    } finally {
      api.renewNow = real;
      api.overlordLadder = realLadder;
      useOverlordStore.setState({ ladder: { state: 'loading' } });
    }
  });
});
