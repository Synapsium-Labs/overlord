// Renew now for the Overlord (spec `docs/superpowers/specs/2026-12-21-overlord-renew-control-design.md`, plan
// `docs/superpowers/plans/2026-12-21-overlord-renew-control.md`, slice `renew-control`). The slice's tests PR:
//
//   * PASSING CONTROLS (Delivery step 2): today's coordinator offer and its substrate-fault gate, which the slice keeps.
//   * STRICT EXPECTED FAILURES (Delivery step 3), one per scenario of the acceptance table, each under its issued id:
//     the offer follows the session's own generation (a live one, the Overlord's included, and nothing else); a waiting
//     request is sent once and reads Requested; the row says when renewal waits and why; and it reads Renewed only when the
//     generation has advanced with phase live and, for the Overlord, the rung has left chat-only, else Not restored.
//
// The implementation PR removes only the `.fails` markers. The hold-off rides the generation as an additive, optional field
// beside `due` (`holdOff`, its end in wall-clock ms): the frame does not carry it today (measured for this PR). Fixture ids
// only; `api.renewNow` is a spy, so nothing renews.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ToastHost } from '@overlord/ui';
import type { FleetSession } from '../../shared/api';
import type { SessionGeneration } from '../../shared/sessionGeneration';
import type { LadderWire, Rung } from '../../shared/overlord-ladder';
import { renewalTriggerWords } from '../../shared/continuity';
import { api } from '../src/lib/api';
import { ApiError } from '../src/lib/apiError';
import { DOOR_EVENT } from '../src/command/door';
import { useOverlordStore } from '../src/stores/overlord';
import { sessionMenu } from '../src/session/sessionMenu';
import { generationLineOf } from '../src/session/generationWords';
import { fleetSession } from './fleetFixture';
import { SessionHeaderHost, type HeaderHostProps } from './sessionHost';

const NOW = 1_800_000_000_000;
const FAULT = { at: 1, text: 'tmux socket gone' };
const FAULT_TITLE = 'tmux unreachable — tmux socket gone';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useOverlordStore.setState({ ladder: { state: 'loading' } });
});

/** A live generation, cast as the frame is: `holdOff` is the field this slice adds beside `due`. */
const live = (o: Record<string, unknown> = {}): SessionGeneration =>
  ({ kind: 'live', term: 1, n: 5, due: { kind: 'none' }, ...o } as unknown as SessionGeneration);

/** A session of `role` on its own id (a request a test leaves waiting never reaches another test's row). */
const session = (id: string, role: 'coordinator' | 'overlord' | null, generation?: unknown, over: Partial<FleetSession> = {}): FleetSession =>
  fleetSession({
    id, project: 'project-a', role, status: 'idle', bucket: 'idle',
    ...(generation === undefined ? {} : { generation: generation as SessionGeneration }), ...over,
  });

const props = (s: FleetSession): HeaderHostProps => ({
  session: s, status: 'idle', statusUpdatedAt: null, onInterrupt: vi.fn(), onBack: vi.fn(),
  onOpenTerminal: vi.fn(), onChangeModel: vi.fn(), onChangeEffort: vi.fn(), onMoveAccount: vi.fn(), onArchive: vi.fn(),
  onRestore: vi.fn(), onOpenHistory: vi.fn(), onReapWorkspace: vi.fn(), card: true,
});

const overview = (): HTMLElement => document.querySelector<HTMLElement>('[data-section="overview"]')!;
const renewRow = (): HTMLButtonElement | null => overview().querySelector<HTMLButtonElement>('button[data-command="session-renew"]');
/** What the Renew now row says: its visible words and the descriptions it gives a screen reader. */
const rowWords = (): string => {
  const row = renewRow();
  if (row === null) return '';
  const described = (row.getAttribute('aria-describedby') ?? '').split(' ').filter((x) => x !== '')
    .map((id) => document.getElementById(id)?.textContent ?? '');
  return [row.textContent ?? '', ...described].join(' ');
};
const settle = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const runRenew = async (): Promise<void> => {
  await act(async () => { window.dispatchEvent(new CustomEvent<string>(DOOR_EVENT, { detail: 'session-renew' })); });
  await settle();
};
const paletteOffers = (): boolean => {
  fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
  const found = screen.queryByRole('option', { name: /Renew now/ }) !== null;
  fireEvent.keyDown(document.body, { key: 'Escape' });
  return found;
};

/** The ladder's answer with `effectiveRung`, as the Overlord store holds it. */
const ladder = (effectiveRung: Rung): LadderWire => ({
  ok: true, operatorRung: 'full', operatorRungSource: 'set', effectiveRung, binding: [], latches: [], conditions: [], readBy: [],
  lastChange: null, rungs: [],
});
const holdLadder = (effectiveRung: Rung): void => {
  vi.spyOn(api, 'overlordLadder').mockResolvedValue(ladder(effectiveRung));
  act(() => { useOverlordStore.setState({ ladder: { state: 'answered', value: ladder(effectiveRung), at: NOW } }); });
};

// ── Passing controls (Delivery step 2): what the slice keeps ────────────────────────────────────────────────────────────

describe('today\'s coordinator offer and its fault gate (passing controls)', () => {
  it('a coordinator with a live generation is offered Renew now, enabled, between Move and Archive', () => {
    const entries = sessionMenu(session('lane-a-project-a-c1', 'coordinator', live()));
    const list = entries.map((e) => e.id);
    expect(list.indexOf('session-renew')).toBe(list.indexOf('session-swap') + 1);
    expect(list.indexOf('session-renew')).toBeLessThan(list.indexOf('session-archive'));
    expect(entries.find((e) => e.id === 'session-renew')).toEqual({ id: 'session-renew', label: 'Renew now', enabled: true, title: undefined });
  });

  it('under a substrate fault it is disabled with the fault\'s words, as Move is', () => {
    const entries = sessionMenu(session('lane-a-project-a-c2', 'coordinator', live(), { substrate: FAULT }));
    const renew = entries.find((e) => e.id === 'session-renew');
    const move = entries.find((e) => e.id === 'session-swap');
    expect(renew).toMatchObject({ enabled: false, title: FAULT_TITLE });
    expect(move).toMatchObject({ enabled: false, title: FAULT_TITLE });
  });

  it('a worker with no generation, and no row at all, are not offered it', () => {
    expect(sessionMenu(session('lane-a-project-a-w1', null, { kind: 'none' })).map((e) => e.id)).not.toContain('session-renew');
    expect(sessionMenu(null).map((e) => e.id)).not.toContain('session-renew');
  });

  it('the coordinator\'s card row and palette command run the one request', async () => {
    const spy = vi.spyOn(api, 'renewNow').mockResolvedValue({ ok: true, id: 1, shadow: false });
    render(<><ToastHost /><SessionHeaderHost {...props(session('lane-a-project-a-c3', 'coordinator', live()))} /></>);
    expect(paletteOffers()).toBe(true);
    fireEvent.click(within(overview()).getByRole('button', { name: /Renew now/ }));
    await settle();
    expect(spy).toHaveBeenCalledWith('lane-a-project-a-c3');
  });
});

// ── Strict expected failures (Delivery step 3): one per scenario ───────────────────────────────────────────────────────

describe('Renew now for the Overlord (strict expected failures until the implementation PR)', () => {
  // @promise OVD-S98
  it.fails('offers Renew now where the generation reads live, the Overlord included, with the fault gate of Move; never elsewhere', () => {
    const body = session('overlord-a1b2c3d4', 'overlord', live());
    expect(sessionMenu(body).find((e) => e.id === 'session-renew')).toMatchObject({ label: 'Renew now', enabled: true });
    const faulted = sessionMenu({ ...body, substrate: FAULT });
    expect(faulted.find((e) => e.id === 'session-renew')).toMatchObject({ enabled: false, title: FAULT_TITLE });
    expect(faulted.find((e) => e.id === 'session-swap')).toMatchObject({ enabled: false, title: FAULT_TITLE });
    // No live generation, whatever the role: none, unmeasured, and a server that did not say (unknown).
    for (const g of [{ kind: 'none' }, { kind: 'unmeasured', what: 'the generations' }, undefined]) {
      for (const role of ['coordinator', 'overlord'] as const) {
        expect(sessionMenu(session(`lane-a-project-a-${role}`, role, g)).map((e) => e.id), `${role} ${JSON.stringify(g)}`)
          .not.toContain('session-renew');
      }
    }
    // The card and the palette draw what the entry offers.
    render(<SessionHeaderHost {...props(body)} />);
    expect(renewRow()).not.toBeNull();
    expect(paletteOffers()).toBe(true);
  });

  // @promise OVD-S99
  it.fails('sends one request while one waits, and a renew-pending answer reads Requested, never an error', async () => {
    let answer: (v: { ok: true; id: number; shadow: boolean }) => void = () => {};
    const spy = vi.spyOn(api, 'renewNow').mockImplementation(() => new Promise((r) => { answer = r; }));
    const s = session('lane-a-project-a-c4', 'coordinator', live());
    render(<><ToastHost /><SessionHeaderHost {...props(s)} /></>);
    await runRenew();
    await runRenew(); // pressed again while the first is in flight
    expect(spy).toHaveBeenCalledTimes(1);
    await act(async () => { answer({ ok: true, id: 1, shadow: false }); });
    await settle();
    expect(rowWords()).toMatch(/Requested/);
    expect(renewRow()).toBeDisabled();
    await runRenew(); // and again once it is recorded
    expect(spy).toHaveBeenCalledTimes(1);
    cleanup();

    // The server already holds a request of this session's: its renew-pending reads the same, not as a failure.
    vi.spyOn(api, 'renewNow').mockRejectedValue(new ApiError(409, { ok: false, error: 'renew-pending' }));
    render(<><ToastHost /><SessionHeaderHost {...props(session('lane-a-project-a-c5', 'coordinator', live()))} /></>);
    await runRenew();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(rowWords()).toMatch(/Requested/);
    expect(renewRow()).toBeDisabled();
  });

  // @promise OVD-S100
  it.fails('says that renewal waits and why, for a hold-off after a degraded renewal or a due not started, never that one is under way', () => {
    const UNDER_WAY = /renewing|in flight|under way/i;
    const due = generationLineOf(session('lane-a-project-a-c6', 'coordinator', live({ due: { kind: 'due', why: 'hard-cap', cls: 'hard' } })));
    expect(due?.text).toMatch(/wait/i);
    expect(due?.spoken).toContain(renewalTriggerWords('hard-cap'));
    expect(due?.spoken).not.toMatch(UNDER_WAY);
    const held = generationLineOf(session('lane-a-project-a-c7', 'coordinator', live({ holdOff: { until: NOW + 60_000 } })));
    expect(held?.text).toMatch(/wait/i);
    expect(held?.spoken).toMatch(/hold-off|held off/i);
    expect(held?.spoken).not.toMatch(UNDER_WAY);
    // The Overlord's row says the same.
    const body = generationLineOf(session('overlord-a1b2c3d4', 'overlord', live({ holdOff: { until: NOW + 60_000 } })));
    expect(body?.text).toMatch(/wait/i);
  });

  // @promise OVD-S101
  it.fails('reads Renewed only when the generation advanced with phase live and the Overlord left chat-only, else Not restored', async () => {
    vi.spyOn(api, 'renewNow').mockResolvedValue({ ok: true, id: 1, shadow: false });

    // A coordinator: recorded is not restored; a walk in flight is not restored; the next generation, live, is Renewed.
    const coord = 'lane-a-project-a-c8';
    const { rerender } = render(<><ToastHost /><SessionHeaderHost {...props(session(coord, 'coordinator', live({ n: 5 })))} /></>);
    await runRenew();
    expect(rowWords()).not.toMatch(/Renewed/);
    rerender(<><ToastHost /><SessionHeaderHost {...props(session(coord, 'coordinator', live({ n: 5, phase: 'renewing' })))} /></>);
    expect(rowWords()).not.toMatch(/Renewed/);
    rerender(<><ToastHost /><SessionHeaderHost {...props(session(coord, 'coordinator', live({ n: 6 })))} /></>);
    expect(rowWords()).toMatch(/Renewed/);
    cleanup();

    // A degraded renewal reported instead: Not restored, naming the step that failed.
    const stopped = 'lane-a-project-a-c9';
    const second = render(<><ToastHost /><SessionHeaderHost {...props(session(stopped, 'coordinator', live({ n: 5 })))} /></>);
    await runRenew();
    second.rerender(<><ToastHost /><SessionHeaderHost {...props(session(stopped, 'coordinator', live({ n: 5, phase: 'degraded' })))} /></>);
    expect(rowWords()).toMatch(/Not restored/);
    expect(rowWords()).toMatch(/renewal stopped/i);
    expect(rowWords()).not.toMatch(/Renewed/);
    cleanup();

    // The Overlord: the next generation while the rung is still chat-only is Not restored; once it leaves chat-only, Renewed.
    holdLadder('chat');
    const body = 'overlord-a1b2c3d4';
    const third = render(<><ToastHost /><SessionHeaderHost {...props(session(body, 'overlord', live({ n: 5 })))} /></>);
    await runRenew();
    third.rerender(<><ToastHost /><SessionHeaderHost {...props(session(body, 'overlord', live({ n: 6 })))} /></>);
    expect(rowWords()).toMatch(/Not restored/);
    expect(rowWords()).toMatch(/chat-only/i);
    holdLadder('full');
    third.rerender(<><ToastHost /><SessionHeaderHost {...props(session(body, 'overlord', live({ n: 6 })))} /></>);
    expect(rowWords()).toMatch(/Renewed/);
    expect(rowWords()).not.toMatch(/Not restored/);
  });
});
